import { Router } from 'express';
import { z } from 'zod';
import Sprint from '../models/Sprint.js';
import Issue from '../models/Issue.js';
import Project from '../models/Project.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { ApiError, notFound } from '../utils/ApiError.js';
import { logActivity } from '../utils/activity.js';
import { notify } from '../utils/notify.js';
import { emitToWorkspace } from '../socket.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const dateish = z.union([z.coerce.date(), z.literal(''), z.null()]).transform((v) => v || null);
const manage = requireRole('ADMIN', 'MANAGER');

const sprintBody = z.object({
  project: objectId,
  name: z.string().trim().min(2).max(100),
  goal: z.string().max(1000).optional(),
  startDate: dateish.optional(),
  endDate: dateish.optional(),
});

async function sprintStats(sprintIds) {
  const rows = await Issue.aggregate([
    { $match: { sprint: { $in: sprintIds } } },
    {
      $group: {
        _id: '$sprint',
        totalIssues: { $sum: 1 },
        completedIssues: { $sum: { $cond: [{ $eq: ['$status', 'DONE'] }, 1, 0] } },
        totalPoints: { $sum: { $ifNull: ['$storyPoints', 0] } },
        completedPoints: { $sum: { $cond: [{ $eq: ['$status', 'DONE'] }, { $ifNull: ['$storyPoints', 0] }, 0] } },
      },
    },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r]));
}

const empty = { totalIssues: 0, completedIssues: 0, totalPoints: 0, completedPoints: 0 };

async function loadSprint(req) {
  const sprint = await Sprint.findOne({ _id: req.params.id, workspace: req.workspace._id });
  if (!sprint) throw notFound('Sprint');
  return sprint;
}

const log = (req, sprint, action, message) =>
  logActivity({ workspace: req.workspace._id, actor: req.user._id, entityType: 'SPRINT', entityId: sprint._id, entityKey: sprint.name, action, message });

const changed = (req, sprint) => emitToWorkspace(req.workspace._id, 'sprint:changed', { id: String(sprint._id), project: String(sprint.project) });

router.get('/', async (req, res) => {
  const filter = { workspace: req.workspace._id };
  if (req.query.project) filter.project = req.query.project;
  if (req.query.status) filter.status = req.query.status;
  const sprints = await Sprint.find(filter).populate('project', 'name key').sort({ status: 1, createdAt: -1 }).lean();
  const stats = await sprintStats(sprints.map((s) => s._id));
  const order = { ACTIVE: 0, PLANNED: 1, COMPLETED: 2 };
  sprints.sort((a, b) => order[a.status] - order[b.status]);
  res.json({ sprints: sprints.map((s) => ({ ...s, stats: s.status === 'COMPLETED' && s.summary?.totalIssues != null ? s.summary : stats[String(s._id)] || empty })) });
});

router.post('/', manage, validate(sprintBody), async (req, res) => {
  const project = await Project.findOne({ _id: req.body.project, workspace: req.workspace._id });
  if (!project) throw new ApiError(400, 'Project not found');
  if (req.body.startDate && req.body.endDate && req.body.endDate < req.body.startDate) throw new ApiError(400, 'End date must be after start date');
  const sprint = await Sprint.create({ ...req.body, workspace: req.workspace._id, createdBy: req.user._id });
  await log(req, sprint, 'CREATED', `${req.user.name} created sprint "${sprint.name}" in ${project.key}`);
  changed(req, sprint);
  res.status(201).json({ sprint });
});

router.patch('/:id', manage, validate(sprintBody.partial().omit({ project: true })), async (req, res) => {
  const sprint = await loadSprint(req);
  if (sprint.status === 'COMPLETED') throw new ApiError(400, 'Completed sprints cannot be edited');
  Object.assign(sprint, req.body);
  if (sprint.startDate && sprint.endDate && sprint.endDate < sprint.startDate) throw new ApiError(400, 'End date must be after start date');
  await sprint.save();
  await log(req, sprint, 'UPDATED', `${req.user.name} updated sprint "${sprint.name}"`);
  changed(req, sprint);
  res.json({ sprint });
});

router.delete('/:id', manage, async (req, res) => {
  const sprint = await loadSprint(req);
  if (sprint.status !== 'PLANNED') throw new ApiError(400, 'Only planned sprints can be deleted');
  await Issue.updateMany({ sprint: sprint._id }, { $set: { sprint: null } });
  await sprint.deleteOne();
  await log(req, sprint, 'DELETED', `${req.user.name} deleted sprint "${sprint.name}"`);
  changed(req, sprint);
  res.json({ message: 'Sprint deleted' });
});

router.post('/:id/start', manage, async (req, res) => {
  const sprint = await loadSprint(req);
  if (sprint.status !== 'PLANNED') throw new ApiError(400, 'Only planned sprints can be started');
  const active = await Sprint.exists({ project: sprint.project, status: 'ACTIVE' });
  if (active) throw new ApiError(409, 'This project already has an active sprint. Complete it first.');
  const count = await Issue.countDocuments({ sprint: sprint._id });
  if (!count) throw new ApiError(400, 'Add at least one ticket to the sprint before starting it');
  sprint.status = 'ACTIVE';
  sprint.startedAt = new Date();
  sprint.startDate = sprint.startDate || new Date();
  if (!sprint.endDate) sprint.endDate = new Date(Date.now() + 14 * 86_400_000);
  await sprint.save();
  const [project, assignees] = await Promise.all([Project.findById(sprint.project).select('members key'), Issue.distinct('assignee', { sprint: sprint._id })]);
  await notify({
    users: [...(project?.members || []), ...assignees],
    workspace: req.workspace._id,
    type: 'SPRINT_STARTED',
    title: `Sprint "${sprint.name}" started`,
    message: `${count} tickets • ends ${sprint.endDate.toDateString()}`,
    link: '/sprints',
    actor: req.user._id,
  });
  await log(req, sprint, 'STARTED', `${req.user.name} started sprint "${sprint.name}"`);
  changed(req, sprint);
  res.json({ sprint });
});

router.post('/:id/complete', manage, validate(z.object({ moveTo: z.union([objectId, z.literal('backlog')]).default('backlog') })), async (req, res) => {
  const sprint = await loadSprint(req);
  if (sprint.status !== 'ACTIVE') throw new ApiError(400, 'Only active sprints can be completed');
  let target = null;
  if (req.body.moveTo !== 'backlog') {
    const next = await Sprint.findOne({ _id: req.body.moveTo, project: sprint.project, status: 'PLANNED' });
    if (!next) throw new ApiError(400, 'Target sprint must be a planned sprint of the same project');
    target = next._id;
  }
  const stats = (await sprintStats([sprint._id]))[String(sprint._id)] || empty;
  const carried = await Issue.updateMany({ sprint: sprint._id, status: { $ne: 'DONE' } }, { $set: { sprint: target } });
  sprint.status = 'COMPLETED';
  sprint.completedAt = new Date();
  sprint.summary = { ...stats, carriedOver: carried.modifiedCount };
  await sprint.save();
  await log(
    req,
    sprint,
    'COMPLETED',
    `${req.user.name} completed sprint "${sprint.name}" (${stats.completedIssues}/${stats.totalIssues} tickets, ${stats.completedPoints}/${stats.totalPoints} pts)`
  );
  changed(req, sprint);
  emitToWorkspace(req.workspace._id, 'issue:changed', { kind: 'bulk', project: String(sprint.project) });
  res.json({ sprint });
});

router.post('/:id/issues', validate(z.object({ issueIds: z.array(objectId).min(1) })), async (req, res) => {
  const sprint = await loadSprint(req);
  if (sprint.status === 'COMPLETED') throw new ApiError(400, 'Cannot add tickets to a completed sprint');
  const r = await Issue.updateMany({ _id: { $in: req.body.issueIds }, project: sprint.project, workspace: req.workspace._id }, { $set: { sprint: sprint._id } });
  await log(req, sprint, 'ISSUES_ADDED', `${req.user.name} added ${r.modifiedCount} ticket(s) to "${sprint.name}"`);
  changed(req, sprint);
  emitToWorkspace(req.workspace._id, 'issue:changed', { kind: 'bulk', project: String(sprint.project) });
  res.json({ added: r.modifiedCount });
});

router.delete('/:id/issues/:issueId', async (req, res) => {
  const sprint = await loadSprint(req);
  if (sprint.status === 'COMPLETED') throw new ApiError(400, 'Cannot modify a completed sprint');
  await Issue.updateOne({ _id: req.params.issueId, sprint: sprint._id }, { $set: { sprint: null } });
  changed(req, sprint);
  emitToWorkspace(req.workspace._id, 'issue:changed', { kind: 'bulk', project: String(sprint.project) });
  res.json({ message: 'Removed from sprint' });
});

export default router;
