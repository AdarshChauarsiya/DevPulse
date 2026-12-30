import { Router } from 'express';
import { z } from 'zod';
import Issue from '../models/Issue.js';
import Project from '../models/Project.js';
import Sprint from '../models/Sprint.js';
import Comment from '../models/Comment.js';
import ActivityLog from '../models/ActivityLog.js';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { upload, toAttachment } from '../middleware/upload.js';
import { ApiError, forbidden, notFound } from '../utils/ApiError.js';
import { ISSUE_TYPES, ISSUE_STATUSES, PRIORITIES, LINK_TYPES, MANAGER_ROLES } from '../utils/constants.js';
import { escapeRegex, isId, paginate, pageResult, USER_FIELDS, sameId } from '../utils/helpers.js';
import { logActivity } from '../utils/activity.js';
import { notify } from '../utils/notify.js';
import { emitToWorkspace } from '../socket.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const optionalId = z.union([objectId, z.literal(''), z.null()]).transform((v) => v || null);
const dateish = z.union([z.coerce.date(), z.literal(''), z.null()]).transform((v) => v || null);

const issueBody = z.object({
  project: objectId,
  type: z.enum(ISSUE_TYPES).default('TASK'),
  title: z.string().trim().min(2).max(200),
  description: z.string().max(20000).optional(),
  status: z.enum(ISSUE_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  assignee: optionalId.optional(),
  dueDate: dateish.optional(),
  labels: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
  storyPoints: z.union([z.coerce.number().min(0).max(100), z.null()]).optional(),
  sprint: optionalId.optional(),
  parent: optionalId.optional(),
  linkedRequest: optionalId.optional(),
  order: z.number().optional(),
});

const LABELS = {
  status: 'status',
  priority: 'priority',
  assignee: 'assignee',
  title: 'title',
  description: 'description',
  dueDate: 'due date',
  type: 'type',
  storyPoints: 'story points',
  labels: 'labels',
  sprint: 'sprint',
  parent: 'parent',
};

export const ISSUE_POPULATE = [
  { path: 'assignee', select: USER_FIELDS },
  { path: 'reporter', select: USER_FIELDS },
  { path: 'project', select: 'name key color' },
  { path: 'sprint', select: 'name status' },
  { path: 'parent', select: 'key title type status' },
];

const LIST_EXCLUDE = '-description -attachments -links -__v';

/** Accepts a Mongo id or an issue key like TEAM-101. */
async function loadIssue(req, idOrKey = req.params.id) {
  const filter = { workspace: req.workspace._id };
  if (isId(idOrKey)) filter._id = idOrKey;
  else filter.key = String(idOrKey).toUpperCase();
  const issue = await Issue.findOne(filter);
  if (!issue) throw notFound('Issue');
  return issue;
}

const broadcast = (req, issue, kind = 'updated') =>
  emitToWorkspace(req.workspace._id, 'issue:changed', { kind, id: String(issue._id), project: String(issue.project), key: issue.key, by: String(req.user._id) });

async function validateRefs(req, body, projectId) {
  if (body.assignee && !req.workspace.members.some((m) => String(m.user) === String(body.assignee))) {
    throw new ApiError(400, 'Assignee must be a workspace member');
  }
  if (body.sprint) {
    const sprint = await Sprint.findOne({ _id: body.sprint, project: projectId });
    if (!sprint) throw new ApiError(400, 'Sprint does not belong to this project');
    if (sprint.status === 'COMPLETED') throw new ApiError(400, 'Cannot add tickets to a completed sprint');
  }
  if (body.parent) {
    const parent = await Issue.findOne({ _id: body.parent, workspace: req.workspace._id });
    if (!parent) throw new ApiError(400, 'Parent ticket not found');
  }
}

// ---------- List / search ----------
router.get('/', async (req, res) => {
  const q = req.query;
  const filter = { workspace: req.workspace._id };
  for (const f of ['project', 'status', 'priority', 'type', 'sprint', 'parent']) {
    if (q[f]) {
      const values = String(q[f]).split(',');
      filter[f] = values.length > 1 ? { $in: values } : values[0];
    }
  }
  if (q.assignee === 'me') filter.assignee = req.user._id;
  else if (q.assignee === 'unassigned') filter.assignee = null;
  else if (q.assignee) filter.assignee = q.assignee;
  if (q.reporter === 'me') filter.reporter = req.user._id;
  if (q.backlog === 'true') filter.sprint = null;
  if (q.excludeDone === 'true') filter.status = { $ne: 'DONE' };
  if (q.overdue === 'true') Object.assign(filter, { status: { $ne: 'DONE' }, dueDate: { $lt: new Date() } });
  if (q.from || q.to) {
    filter.createdAt = {};
    if (q.from) filter.createdAt.$gte = new Date(q.from);
    if (q.to) filter.createdAt.$lte = new Date(new Date(q.to).getTime() + 86_399_999);
  }
  if (q.label) filter.labels = q.label;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ title: rx }, { key: rx }, { labels: rx }];
  }
  const sorts = {
    latest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    updated: { updatedAt: -1 },
    due: { dueDate: 1 },
    board: { order: 1, createdAt: -1 },
  };
  const p = paginate(q);
  const [items, total] = await Promise.all([
    // List views never render long text / files, so skip them (boards load up to 500 tickets).
    Issue.find(filter)
      .select(LIST_EXCLUDE)
      .sort(sorts[q.sort] || sorts.latest)
      .skip(p.skip)
      .limit(p.limit)
      .populate(ISSUE_POPULATE)
      .lean(),
    Issue.countDocuments(filter),
  ]);
  if (q.sort === 'priority') {
    const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    items.sort((a, b) => rank[a.priority] - rank[b.priority]);
  }
  res.json(pageResult(items, total, p));
});

// ---------- Create ----------
router.post('/', validate(issueBody), async (req, res) => {
  const project = await Project.findOne({ _id: req.body.project, workspace: req.workspace._id, archived: false });
  if (!project) throw new ApiError(400, 'Project not found or archived');
  await validateRefs(req, req.body, project._id);
  if (req.body.type === 'SUBTASK' && !req.body.parent) throw new ApiError(400, 'A subtask needs a parent ticket');

  const updated = await Project.findByIdAndUpdate(project._id, { $inc: { issueCounter: 1 } }, { new: true });
  const number = updated.issueCounter;
  const status = req.body.status || 'TODO';
  const last = await Issue.findOne({ project: project._id, status }).sort('-order').select('order');
  const issue = await Issue.create({
    priority: req.workspace.settings?.defaultIssuePriority || 'MEDIUM',
    ...req.body,
    status,
    workspace: req.workspace._id,
    key: `${project.key}-${number}`,
    number,
    reporter: req.user._id,
    order: (last?.order ?? 0) + 1000,
    completedAt: status === 'DONE' ? new Date() : undefined,
  });

  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'ISSUE',
    entityId: issue._id,
    entityKey: issue.key,
    action: 'CREATED',
    message: `Ticket created by ${req.user.name}`,
  });
  if (issue.assignee) {
    const assignee = await User.findById(issue.assignee).select('name');
    await logActivity({
      workspace: req.workspace._id,
      actor: req.user._id,
      entityType: 'ISSUE',
      entityId: issue._id,
      entityKey: issue.key,
      action: 'ASSIGNED',
      message: `Assigned to ${assignee?.name}`,
    });
    await notify({
      users: [issue.assignee],
      workspace: req.workspace._id,
      type: 'TASK_ASSIGNED',
      title: `${req.user.name} assigned you ${issue.key}`,
      message: issue.title,
      link: `/issues/${issue.key}`,
      actor: req.user._id,
    });
  }
  broadcast(req, issue, 'created');
  await issue.populate(ISSUE_POPULATE);
  res.status(201).json({ issue });
});

// ---------- Detail ----------
router.get('/:id', async (req, res) => {
  const issue = await loadIssue(req);
  await issue.populate([
    ...ISSUE_POPULATE,
    { path: 'links.issue', select: 'key title status type priority' },
    { path: 'attachments.uploadedBy', select: 'name' },
    { path: 'linkedRequest', select: 'key title status type' },
  ]);
  const children = await Issue.find({ parent: issue._id }).select('key title status type priority assignee storyPoints').populate('assignee', USER_FIELDS).lean();
  res.json({ issue, children });
});

router.get('/:id/activity', async (req, res) => {
  const issue = await loadIssue(req);
  const activity = await ActivityLog.find({ workspace: req.workspace._id, entityType: 'ISSUE', entityId: issue._id })
    .sort('createdAt')
    .populate('actor', 'name avatar')
    .lean();
  res.json({ activity });
});

// ---------- Update ----------
router.patch('/:id', validate(issueBody.partial().omit({ project: true })), async (req, res) => {
  const issue = await loadIssue(req);
  await validateRefs(req, req.body, issue.project);
  if (req.body.parent && String(req.body.parent) === String(issue._id)) throw new ApiError(400, 'A ticket cannot be its own parent');

  const changes = [];
  for (const [field, value] of Object.entries(req.body)) {
    const before = issue[field];
    const same =
      field === 'labels'
        ? JSON.stringify(before || []) === JSON.stringify(value || [])
        : field === 'dueDate'
          ? (before?.getTime?.() ?? null) === (value ? new Date(value).getTime() : null)
          : String(before ?? '') === String(value ?? '');
    if (!same && field !== 'order') changes.push({ field, before, after: value });
    issue[field] = value;
  }
  if (req.body.status) {
    if (req.body.status === 'DONE' && !issue.completedAt) issue.completedAt = new Date();
    if (req.body.status !== 'DONE') issue.completedAt = undefined;
  }
  if (req.body.dueDate !== undefined) {
    issue.dueSoonNotified = false;
    issue.overdueNotified = false;
  }
  await issue.save();

  const base = { workspace: req.workspace._id, actor: req.user._id, entityType: 'ISSUE', entityId: issue._id, entityKey: issue.key };
  for (const c of changes) {
    if (c.field === 'status') {
      await logActivity({ ...base, action: 'STATUS_CHANGED', message: `Status changed to ${c.after.replace('_', ' ')}`, meta: { from: c.before, to: c.after } });
      await notify({
        users: [issue.assignee, issue.reporter],
        workspace: req.workspace._id,
        type: 'TASK_STATUS',
        title: `${issue.key} moved to ${c.after.replace('_', ' ')}`,
        message: `${req.user.name} updated "${issue.title}"`,
        link: `/issues/${issue.key}`,
        actor: req.user._id,
      });
    } else if (c.field === 'assignee') {
      const user = c.after ? await User.findById(c.after).select('name') : null;
      await logActivity({ ...base, action: 'ASSIGNED', message: user ? `Assigned to ${user.name}` : 'Unassigned', meta: { from: c.before, to: c.after } });
      if (c.after) {
        await notify({
          users: [c.after],
          workspace: req.workspace._id,
          type: 'TASK_ASSIGNED',
          title: `${req.user.name} assigned you ${issue.key}`,
          message: issue.title,
          link: `/issues/${issue.key}`,
          actor: req.user._id,
        });
      }
    } else if (c.field === 'description') {
      await logActivity({ ...base, action: 'UPDATED', message: `${req.user.name} updated the description` });
    } else {
      const fmt = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? v.join(', ') : v ?? 'none');
      await logActivity({
        ...base,
        action: 'UPDATED',
        message: `${req.user.name} changed ${LABELS[c.field] || c.field} to ${['sprint', 'parent'].includes(c.field) ? (c.after ? 'a new value' : 'none') : fmt(c.after)}`,
      });
    }
  }
  broadcast(req, issue);
  await issue.populate(ISSUE_POPULATE);
  res.json({ issue });
});

// ---------- Delete ----------
router.delete('/:id', async (req, res) => {
  const issue = await loadIssue(req);
  if (!MANAGER_ROLES.includes(req.role) && !sameId(issue.reporter, req.user)) {
    throw forbidden('Only managers, admins or the reporter can delete a ticket');
  }
  await Promise.all([
    Comment.deleteMany({ entityType: 'ISSUE', entityId: issue._id }),
    Issue.updateMany({ parent: issue._id }, { $unset: { parent: 1 } }),
    Issue.updateMany({ 'links.issue': issue._id }, { $pull: { links: { issue: issue._id } } }),
    issue.deleteOne(),
  ]);
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'ISSUE',
    entityId: issue._id,
    entityKey: issue.key,
    action: 'DELETED',
    message: `${req.user.name} deleted ${issue.key} – ${issue.title}`,
  });
  broadcast(req, issue, 'deleted');
  res.json({ message: 'Ticket deleted' });
});

// ---------- Links ----------
const INVERSE = { RELATES_TO: 'RELATES_TO', BLOCKS: 'IS_BLOCKED_BY', IS_BLOCKED_BY: 'BLOCKS', DUPLICATES: 'DUPLICATES' };

router.post('/:id/links', validate(z.object({ issue: z.string().min(1), type: z.enum(LINK_TYPES).default('RELATES_TO') })), async (req, res) => {
  const issue = await loadIssue(req);
  const target = await loadIssue(req, req.body.issue);
  if (sameId(issue, target)) throw new ApiError(400, 'A ticket cannot link to itself');
  if (issue.links.some((l) => sameId(l.issue, target))) throw new ApiError(409, 'Tickets are already linked');
  issue.links.push({ type: req.body.type, issue: target._id });
  target.links.push({ type: INVERSE[req.body.type], issue: issue._id });
  await Promise.all([issue.save(), target.save()]);
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'ISSUE',
    entityId: issue._id,
    entityKey: issue.key,
    action: 'LINKED',
    message: `${req.user.name} linked ${issue.key} ${req.body.type.toLowerCase().replaceAll('_', ' ')} ${target.key}`,
  });
  broadcast(req, issue);
  res.status(201).json({ message: 'Linked' });
});

router.delete('/:id/links/:targetId', async (req, res) => {
  const issue = await loadIssue(req);
  await Promise.all([
    Issue.updateOne({ _id: issue._id }, { $pull: { links: { issue: req.params.targetId } } }),
    Issue.updateOne({ _id: req.params.targetId, workspace: req.workspace._id }, { $pull: { links: { issue: issue._id } } }),
  ]);
  broadcast(req, issue);
  res.json({ message: 'Link removed' });
});

// ---------- Attachments ----------
router.post('/:id/attachments', upload.array('files', 5), async (req, res) => {
  const issue = await loadIssue(req);
  if (!req.files?.length) throw new ApiError(400, 'No files uploaded');
  issue.attachments.push(...req.files.map((f) => toAttachment(f, req.user._id)));
  await issue.save();
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'ISSUE',
    entityId: issue._id,
    entityKey: issue.key,
    action: 'ATTACHMENT_ADDED',
    message: `${req.user.name} attached ${req.files.map((f) => f.originalname).join(', ')}`,
  });
  broadcast(req, issue);
  res.status(201).json({ attachments: issue.attachments });
});

router.delete('/:id/attachments/:attId', async (req, res) => {
  const issue = await loadIssue(req);
  const att = issue.attachments.id(req.params.attId);
  if (!att) throw notFound('Attachment');
  if (!sameId(att.uploadedBy, req.user) && !MANAGER_ROLES.includes(req.role)) throw forbidden();
  att.deleteOne();
  await issue.save();
  broadcast(req, issue);
  res.json({ message: 'Attachment removed' });
});

export default router;
