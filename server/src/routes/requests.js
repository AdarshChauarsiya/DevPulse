import { Router } from 'express';
import { z } from 'zod';
import Request from '../models/Request.js';
import Issue from '../models/Issue.js';
import ActivityLog from '../models/ActivityLog.js';
import Deployment from '../models/Deployment.js';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { upload, toAttachment } from '../middleware/upload.js';
import { ApiError, forbidden, notFound } from '../utils/ApiError.js';
import {
  REQUEST_TYPES,
  ENVIRONMENTS,
  PRIORITIES,
  RISK_LEVELS,
  CMR_CATEGORIES,
  INFRA_CATEGORIES,
  MCR_CATEGORIES,
  MANAGER_ROLES,
} from '../utils/constants.js';
import { escapeRegex, isId, nextSeq, paginate, pageResult, sameId, USER_FIELDS } from '../utils/helpers.js';
import { logActivity } from '../utils/activity.js';
import { notify, membersWithRoles } from '../utils/notify.js';
import { emitToWorkspace } from '../socket.js';
import { ACTIONS, denialReason, availableActions } from '../services/workflow.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const optionalId = z.union([objectId, z.literal(''), z.null()]).transform((v) => v || null);
const dateish = z.union([z.coerce.date(), z.literal(''), z.null()]).transform((v) => v || null);
const text = (max) => z.string().max(max).optional();

const TYPE_NAMES = { CMR: 'Change Management Request', INFRA: 'Infrastructure Request', MCR: 'Minor Change Request' };
const CATEGORIES = { CMR: CMR_CATEGORIES, INFRA: INFRA_CATEGORIES, MCR: MCR_CATEGORIES };
const START_SEQ = { CMR: 1000, INFRA: 2000, MCR: 3000 };

const baseFields = {
  title: z.string().trim().min(3).max(200),
  description: text(20000),
  justification: text(5000),
  category: z.string().max(50).optional(),
  environment: z.enum(ENVIRONMENTS).optional(),
  priority: z.enum(PRIORITIES).optional(),
  affectedService: text(200),
  project: optionalId.optional(),
  reviewer: optionalId.optional(),
  assignee: optionalId.optional(),
  requestedDate: dateish.optional(),
  riskLevel: z.enum(RISK_LEVELS).optional(),
  impactLevel: z.enum(RISK_LEVELS).optional(),
  implementationPlan: text(10000),
  rollbackPlan: text(10000),
  testingPlan: text(10000),
  resourceRequirements: text(5000),
  additionalInfo: text(5000),
  reason: text(5000),
  currentValue: text(2000),
  proposedValue: text(2000),
  linkedIssues: z.array(objectId).max(50).optional(),
};

const createSchema = z
  .object({ type: z.enum(REQUEST_TYPES), ...baseFields })
  .superRefine((d, ctx) => {
    const req = (field, msg) => !d[field]?.toString().trim() && ctx.addIssue({ code: 'custom', path: [field], message: msg || 'Required' });
    if (d.category && !CATEGORIES[d.type].includes(d.category)) ctx.addIssue({ code: 'custom', path: ['category'], message: 'Invalid category' });
    if (d.type === 'CMR') {
      req('justification', 'Business justification is required');
      req('implementationPlan', 'Implementation plan is required');
      req('rollbackPlan', 'Rollback plan is required');
      req('testingPlan', 'Testing plan is required');
      req('riskLevel', 'Risk level is required');
      req('impactLevel', 'Impact level is required');
    }
    if (d.type === 'INFRA') {
      req('category', 'Infrastructure category is required');
      req('justification', 'Business justification is required');
      req('resourceRequirements', 'Resource requirements are required');
    }
    if (d.type === 'MCR') {
      req('reason', 'Reason for change is required');
      req('affectedService', 'Affected service is required');
    }
  });

const NOTE_FIELDS = ['implementationNotes', 'verificationNotes', 'deploymentNotes', 'rollbackInfo'];
const updateSchema = z.object({
  ...Object.fromEntries(Object.entries(baseFields).map(([k, v]) => [k, v.optional()])),
  implementationNotes: text(10000),
  verificationNotes: text(10000),
  deploymentNotes: text(5000),
  rollbackInfo: text(5000),
});

export const REQUEST_POPULATE = [
  { path: 'requester', select: USER_FIELDS },
  { path: 'reviewer', select: USER_FIELDS },
  { path: 'assignee', select: USER_FIELDS },
  { path: 'project', select: 'name key' },
];

async function loadRequest(req, id = req.params.id) {
  const filter = { workspace: req.workspace._id };
  if (isId(id)) filter._id = id;
  else filter.key = String(id).toUpperCase();
  const request = await Request.findOne(filter);
  if (!request) throw notFound('Request');
  return request;
}

const changed = (req, r) => emitToWorkspace(req.workspace._id, 'request:changed', { id: String(r._id), type: r.type, status: r.status });
const link = (r) => `/requests/${r._id}`;

function assertMember(req, userId, label) {
  if (userId && !req.workspace.members.some((m) => String(m.user) === String(userId) && m.status === 'ACTIVE')) {
    throw new ApiError(400, `${label} must be an active workspace member`);
  }
}

// ---------- List ----------
router.get('/', async (req, res) => {
  const q = req.query;
  const filter = { workspace: req.workspace._id };
  for (const f of ['type', 'status', 'priority', 'environment', 'category', 'project']) {
    if (q[f]) {
      const v = String(q[f]).split(',');
      filter[f] = v.length > 1 ? { $in: v } : v[0];
    }
  }
  if (q.mine === 'true') filter.requester = req.user._id;
  if (q.assignedToMe === 'true') filter.assignee = req.user._id;
  if (q.from || q.to) {
    filter.createdAt = {};
    if (q.from) filter.createdAt.$gte = new Date(q.from);
    if (q.to) filter.createdAt.$lte = new Date(new Date(q.to).getTime() + 86_399_999);
  }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ title: rx }, { key: rx }, { affectedService: rx }];
  }
  const p = paginate(q);
  const [items, total] = await Promise.all([
    Request.find(filter)
      .select('-timeline -implementationPlan -rollbackPlan -testingPlan -description')
      .sort({ createdAt: q.sort === 'oldest' ? 1 : -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate(REQUEST_POPULATE)
      .lean(),
    Request.countDocuments(filter),
  ]);
  res.json(pageResult(items, total, p));
});

// ---------- Create ----------
router.post('/', validate(createSchema), async (req, res) => {
  const body = req.body;
  assertMember(req, body.reviewer, 'Reviewer');
  assertMember(req, body.assignee, 'Assignee');
  if (body.reviewer && String(body.reviewer) === String(req.user._id)) throw new ApiError(400, 'You cannot be the reviewer of your own request');
  const number = await nextSeq(`${req.workspace._id}:${body.type}`, START_SEQ[body.type]);
  const prefix = body.type === 'INFRA' ? 'INF' : body.type;
  const request = await Request.create({
    ...body,
    workspace: req.workspace._id,
    number,
    key: `${prefix}-${number}`,
    requester: req.user._id,
    status: 'PENDING_APPROVAL',
    timeline: [{ action: 'submitted', toStatus: 'PENDING_APPROVAL', by: req.user._id, role: req.role, comment: 'Request submitted for approval' }],
  });
  if (body.linkedIssues?.length) {
    await Issue.updateMany({ _id: { $in: body.linkedIssues }, workspace: req.workspace._id }, { $set: { linkedRequest: request._id } });
  }
  const managers = body.reviewer ? [body.reviewer] : await membersWithRoles(req.workspace._id, MANAGER_ROLES);
  await notify({
    users: managers,
    workspace: req.workspace._id,
    type: `${body.type}_SUBMITTED`,
    title: `New ${body.type} ${request.key} awaiting approval`,
    message: `${req.user.name}: ${request.title}`,
    link: link(request),
    actor: req.user._id,
  });
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'REQUEST',
    entityId: request._id,
    entityKey: request.key,
    action: 'SUBMITTED',
    message: `${req.user.name} submitted ${TYPE_NAMES[body.type]} ${request.key}`,
    meta: { type: body.type },
  });
  changed(req, request);
  res.status(201).json({ request });
});

// ---------- Detail ----------
router.get('/:id', async (req, res) => {
  const request = await loadRequest(req);
  await request.populate([
    ...REQUEST_POPULATE,
    { path: 'timeline.by', select: USER_FIELDS },
    { path: 'linkedIssues', select: 'key title status type priority' },
    { path: 'attachments.uploadedBy', select: 'name' },
  ]);
  const [deployments, activity] = await Promise.all([
    Deployment.find({ request: request._id }).sort('-createdAt').populate('deployedBy', 'name').lean(),
    ActivityLog.find({ workspace: req.workspace._id, entityType: 'REQUEST', entityId: request._id }).sort('createdAt').populate('actor', 'name avatar').lean(),
  ]);
  const plain = request.toObject();
  const canEdit =
    (sameId(request.requester, req.user) && ['PENDING_APPROVAL', 'CHANGES_REQUESTED'].includes(request.status)) ||
    (MANAGER_ROLES.includes(req.role) && !['CLOSED', 'REJECTED'].includes(request.status));
  res.json({
    request: plain,
    actions: availableActions(request, req.user, req.role),
    permissions: {
      canEdit,
      canEditNotes: !['CLOSED', 'REJECTED'].includes(request.status),
      canAssign: MANAGER_ROLES.includes(req.role) || (request.type === 'INFRA' && req.role === 'DEVOPS'),
    },
    deployments,
    activity,
  });
});

// ---------- Update ----------
router.patch('/:id', validate(updateSchema), async (req, res) => {
  const request = await loadRequest(req);
  if (['CLOSED', 'REJECTED'].includes(request.status)) throw new ApiError(400, 'Closed or rejected requests cannot be modified');
  const isRequester = sameId(request.requester, req.user);
  const isManager = MANAGER_ROLES.includes(req.role);
  const coreFields = Object.keys(req.body).filter((k) => !NOTE_FIELDS.includes(k));
  if (coreFields.length) {
    const editable = (isRequester && ['PENDING_APPROVAL', 'CHANGES_REQUESTED'].includes(request.status)) || isManager;
    if (!editable) throw forbidden('Request details can only be edited by the requester before approval, or by a manager');
    if (req.body.category && !CATEGORIES[request.type].includes(req.body.category)) throw new ApiError(400, 'Invalid category');
  }
  assertMember(req, req.body.reviewer, 'Reviewer');
  assertMember(req, req.body.assignee, 'Assignee');
  if (req.body.reviewer && sameId(req.body.reviewer, request.requester)) throw new ApiError(400, 'The requester cannot review their own request');
  if (req.body.linkedIssues) {
    await Issue.updateMany({ linkedRequest: request._id, _id: { $nin: req.body.linkedIssues } }, { $unset: { linkedRequest: 1 } });
    await Issue.updateMany({ _id: { $in: req.body.linkedIssues }, workspace: req.workspace._id }, { $set: { linkedRequest: request._id } });
  }
  Object.assign(request, req.body);
  await request.save();
  const fields = Object.keys(req.body);
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'REQUEST',
    entityId: request._id,
    entityKey: request.key,
    action: 'UPDATED',
    message: `${req.user.name} updated ${fields.map((f) => f.replace(/([A-Z])/g, ' $1').toLowerCase()).join(', ')}`,
  });
  changed(req, request);
  await request.populate(REQUEST_POPULATE);
  res.json({ request });
});

// ---------- Assign reviewer / implementation owner ----------
router.post('/:id/assign', validate(z.object({ reviewer: optionalId.optional(), assignee: optionalId.optional() })), async (req, res) => {
  const request = await loadRequest(req);
  const isManager = MANAGER_ROLES.includes(req.role);
  const devopsSelf = request.type === 'INFRA' && req.role === 'DEVOPS' && req.body.reviewer === undefined;
  if (!isManager && !devopsSelf) throw forbidden('Only managers can assign reviewers or owners');
  assertMember(req, req.body.reviewer, 'Reviewer');
  assertMember(req, req.body.assignee, 'Assignee');
  if (req.body.reviewer && sameId(req.body.reviewer, request.requester)) throw new ApiError(400, 'The requester cannot review their own request');

  const msgs = [];
  for (const field of ['reviewer', 'assignee']) {
    if (req.body[field] === undefined) continue;
    request[field] = req.body[field];
    const user = req.body[field] ? await User.findById(req.body[field]).select('name') : null;
    const label = field === 'reviewer' ? 'reviewer' : request.type === 'INFRA' ? 'infra engineer' : 'implementation owner';
    msgs.push(user ? `assigned ${user.name} as ${label}` : `removed the ${label}`);
    request.timeline.push({ action: `${field}_assigned`, by: req.user._id, role: req.role, comment: user ? `${user.name} assigned as ${label}` : `${label} removed` });
    if (user) {
      await notify({
        users: [user._id],
        workspace: req.workspace._id,
        type: 'REQUEST_ASSIGNED',
        title: `You were assigned as ${label} on ${request.key}`,
        message: request.title,
        link: link(request),
        actor: req.user._id,
      });
    }
  }
  await request.save();
  if (msgs.length) {
    await logActivity({
      workspace: req.workspace._id,
      actor: req.user._id,
      entityType: 'REQUEST',
      entityId: request._id,
      entityKey: request.key,
      action: 'ASSIGNED',
      message: `${req.user.name} ${msgs.join(' and ')}`,
    });
  }
  changed(req, request);
  res.json({ request });
});

// ---------- Workflow transition (approvals live here) ----------
router.post(
  '/:id/transition',
  validate(z.object({ action: z.enum(Object.keys(ACTIONS)), comment: z.string().trim().max(5000).optional().default('') })),
  async (req, res) => {
    const request = await loadRequest(req);
    const { action, comment } = req.body;
    const def = ACTIONS[action];
    const reason = denialReason(action, request, req.user, req.role);
    if (reason) throw forbidden(reason);
    if (def.requireComment && !comment) {
      throw new ApiError(400, action === 'reject' ? 'A rejection reason is mandatory' : 'Please add a comment explaining the reason');
    }

    const from = request.status;
    request.status = def.to;
    request.timeline.push({ action, fromStatus: from, toStatus: def.to, by: req.user._id, role: req.role, comment, isDecision: !!def.decision });
    if (def.decision) {
      request.decidedAt = new Date();
      if (!request.reviewer) request.reviewer = req.user._id;
    }
    if (action === 'start' && !request.assignee) request.assignee = req.user._id;
    if (action === 'verify' && comment) request.verificationNotes = [request.verificationNotes, comment].filter(Boolean).join('\n');
    if (action === 'close') request.closedAt = new Date();
    await request.save();

    const verb = {
      approve: 'approved',
      reject: 'rejected',
      request_changes: 'requested changes on',
      resubmit: 'resubmitted',
      start: 'started implementing',
      submit_verification: 'marked as implemented',
      verify: 'verified',
      fail_verification: 'failed verification of',
      close: 'closed',
    }[action];

    await logActivity({
      workspace: req.workspace._id,
      actor: req.user._id,
      entityType: 'REQUEST',
      entityId: request._id,
      entityKey: request.key,
      action: action.toUpperCase(),
      message: `${req.user.name} ${verb} ${request.key}${comment ? `: "${comment.slice(0, 120)}"` : ''}`,
      meta: { from, to: def.to, decision: !!def.decision, type: request.type },
    });

    // Who should hear about it
    let recipients = [request.requester, request.assignee];
    if (action === 'resubmit') recipients = request.reviewer ? [request.reviewer] : await membersWithRoles(req.workspace._id, MANAGER_ROLES);
    if (action === 'approve' && request.type === 'INFRA' && !request.assignee) recipients.push(...(await membersWithRoles(req.workspace._id, ['DEVOPS'])));
    if (action === 'submit_verification') {
      if (request.type === 'CMR') recipients.push(...(await membersWithRoles(req.workspace._id, ['QA'])), request.reviewer);
      else recipients.push(request.requester);
    }
    if (action === 'verify' && request.type === 'CMR') recipients.push(request.reviewer ?? null, ...(request.reviewer ? [] : await membersWithRoles(req.workspace._id, MANAGER_ROLES)));
    await notify({
      users: recipients,
      workspace: req.workspace._id,
      type: `${request.type}_${def.to}`,
      title: `${request.key} ${verb.replace(' on', '').replace(' of', '')} by ${req.user.name}`,
      message: comment ? comment.slice(0, 160) : request.title,
      link: link(request),
      actor: req.user._id,
    });

    changed(req, request);
    await request.populate([...REQUEST_POPULATE, { path: 'timeline.by', select: USER_FIELDS }]);
    res.json({ request, actions: availableActions(request, req.user, req.role) });
  }
);

// ---------- Attachments ----------
router.post('/:id/attachments', upload.array('files', 5), async (req, res) => {
  const request = await loadRequest(req);
  if (!req.files?.length) throw new ApiError(400, 'No files uploaded');
  request.attachments.push(...req.files.map((f) => toAttachment(f, req.user._id)));
  await request.save();
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'REQUEST',
    entityId: request._id,
    entityKey: request.key,
    action: 'ATTACHMENT_ADDED',
    message: `${req.user.name} attached ${req.files.map((f) => f.originalname).join(', ')}`,
  });
  changed(req, request);
  res.status(201).json({ attachments: request.attachments });
});

router.delete('/:id/attachments/:attId', async (req, res) => {
  const request = await loadRequest(req);
  const att = request.attachments.id(req.params.attId);
  if (!att) throw notFound('Attachment');
  if (!sameId(att.uploadedBy, req.user) && !MANAGER_ROLES.includes(req.role)) throw forbidden();
  att.deleteOne();
  await request.save();
  changed(req, request);
  res.json({ message: 'Attachment removed' });
});

export default router;
