import { Router } from 'express';
import { z } from 'zod';
import Project from '../models/Project.js';
import Issue from '../models/Issue.js';
import Sprint from '../models/Sprint.js';
import ActivityLog from '../models/ActivityLog.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { notFound } from '../utils/ApiError.js';
import { PROJECT_STATUSES, PRIORITIES } from '../utils/constants.js';
import { escapeRegex, USER_FIELDS } from '../utils/helpers.js';
import { logActivity } from '../utils/activity.js';
import { emitToWorkspace } from '../socket.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const dateish = z.union([z.coerce.date(), z.literal(''), z.null()]).transform((v) => (v ? v : null));

const projectBody = z.object({
  name: z.string().trim().min(2).max(100),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Key must be 2-10 letters/digits starting with a letter'),
  description: z.string().max(5000).optional(),
  lead: objectId.optional().nullable(),
  members: z.array(objectId).optional(),
  startDate: dateish.optional(),
  deadline: dateish.optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
});

async function progressByProject(workspaceId, projectIds) {
  const rows = await Issue.aggregate([
    { $match: { workspace: workspaceId, project: { $in: projectIds } } },
    {
      $group: {
        _id: '$project',
        total: { $sum: 1 },
        done: { $sum: { $cond: [{ $eq: ['$status', 'DONE'] }, 1, 0] } },
        overdue: {
          $sum: { $cond: [{ $and: [{ $ne: ['$status', 'DONE'] }, { $lt: ['$dueDate', new Date()] }, { $gt: ['$dueDate', null] }] }, 1, 0] },
        },
      },
    },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r]));
}

router.get('/', async (req, res) => {
  const filter = { workspace: req.workspace._id, archived: req.query.archived === 'true' };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: rx }, { key: rx }];
  }
  const projects = await Project.find(filter).populate('lead', USER_FIELDS).populate('members', USER_FIELDS).sort('createdAt').lean();
  const stats = await progressByProject(req.workspace._id, projects.map((p) => p._id));
  res.json({
    projects: projects.map((p) => {
      const s = stats[String(p._id)] || { total: 0, done: 0, overdue: 0 };
      return { ...p, stats: { total: s.total, done: s.done, overdue: s.overdue, progress: s.total ? Math.round((s.done / s.total) * 100) : 0 } };
    }),
  });
});

router.post('/', requireRole('ADMIN', 'MANAGER'), validate(projectBody), async (req, res) => {
  const members = new Set([...(req.body.members || []), String(req.user._id)]);
  if (req.body.lead) members.add(req.body.lead);
  const project = await Project.create({
    ...req.body,
    lead: req.body.lead || req.user._id,
    members: [...members],
    workspace: req.workspace._id,
    createdBy: req.user._id,
  });
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'PROJECT',
    entityId: project._id,
    entityKey: project.key,
    action: 'CREATED',
    message: `${req.user.name} created project ${project.key} – ${project.name}`,
  });
  emitToWorkspace(req.workspace._id, 'project:changed', { id: project._id });
  res.status(201).json({ project });
});

router.get('/:id', async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, workspace: req.workspace._id })
    .populate('lead', USER_FIELDS)
    .populate('members', USER_FIELDS)
    .lean();
  if (!project) throw notFound('Project');
  const match = { workspace: req.workspace._id, project: project._id };
  const now = new Date();
  // One pass over the project's issues instead of six separate queries.
  const [[facets], activeSprint, activity] = await Promise.all([
    Issue.aggregate([
      { $match: match },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          byType: [{ $group: { _id: '$type', count: { $sum: 1 } } }],
          byPriority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
          byAssignee: [
            { $match: { status: { $ne: 'DONE' } } },
            { $group: { _id: '$assignee', count: { $sum: 1 } } },
            { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1, avatar: 1 } }] } },
            { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
            { $sort: { count: -1 } },
          ],
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                overdue: { $sum: { $cond: [{ $and: [{ $ne: ['$status', 'DONE'] }, { $gt: ['$dueDate', null] }, { $lt: ['$dueDate', now] }] }, 1, 0] } },
              },
            },
          ],
        },
      },
    ]),
    Sprint.findOne({ project: project._id, status: 'ACTIVE' }).lean(),
    ActivityLog.find({ workspace: req.workspace._id, $or: [{ entityType: 'PROJECT', entityId: project._id }, { entityKey: new RegExp(`^${project.key}-`) }] })
      .sort('-createdAt')
      .limit(15)
      .populate('actor', 'name avatar')
      .lean(),
  ]);
  const { byStatus, byType, byPriority, byAssignee } = facets;
  const { total = 0, overdue = 0 } = facets.totals[0] || {};
  const done = byStatus.find((s) => s._id === 'DONE')?.count || 0;
  res.json({
    project,
    stats: {
      total,
      done,
      overdue,
      progress: total ? Math.round((done / total) * 100) : 0,
      byStatus,
      byType,
      byPriority,
      byAssignee,
    },
    activeSprint,
    activity,
  });
});

router.patch('/:id', requireRole('ADMIN', 'MANAGER'), validate(projectBody.partial().extend({ archived: z.boolean().optional() })), async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, workspace: req.workspace._id });
  if (!project) throw notFound('Project');
  const before = { status: project.status, archived: project.archived };
  Object.assign(project, req.body);
  await project.save();
  let message = `${req.user.name} updated project ${project.key}`;
  if (req.body.archived !== undefined && req.body.archived !== before.archived) {
    message = `${req.user.name} ${project.archived ? 'archived' : 'restored'} project ${project.key}`;
  } else if (req.body.status && req.body.status !== before.status) {
    message = `${req.user.name} changed ${project.key} status to ${project.status}`;
  }
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'PROJECT',
    entityId: project._id,
    entityKey: project.key,
    action: 'UPDATED',
    message,
  });
  emitToWorkspace(req.workspace._id, 'project:changed', { id: project._id });
  res.json({ project });
});

export default router;
