import { Router } from 'express';
import { z } from 'zod';
import Deployment from '../models/Deployment.js';
import Request from '../models/Request.js';
import { validate } from '../middleware/validate.js';
import { requireRole } from '../middleware/auth.js';
import { ApiError, notFound } from '../utils/ApiError.js';
import { ENVIRONMENTS, DEPLOYMENT_STATUSES, ROLLBACK_STATUSES } from '../utils/constants.js';
import { escapeRegex, nextSeq, paginate, pageResult, USER_FIELDS } from '../utils/helpers.js';
import { logActivity } from '../utils/activity.js';
import { notify } from '../utils/notify.js';
import { emitToWorkspace } from '../socket.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const optionalId = z.union([objectId, z.literal(''), z.null()]).transform((v) => v || null);
const dateish = z.union([z.coerce.date(), z.literal(''), z.null()]).transform((v) => v || null);
const canDeploy = requireRole('ADMIN', 'MANAGER', 'DEVOPS', 'DEVELOPER');

const body = z.object({
  request: optionalId.optional(),
  project: optionalId.optional(),
  service: z.string().max(200).optional(),
  environment: z.enum(ENVIRONMENTS),
  version: z.string().trim().min(1).max(50),
  status: z.enum(DEPLOYMENT_STATUSES).optional(),
  rollbackStatus: z.enum(ROLLBACK_STATUSES).optional(),
  notes: z.string().max(5000).optional(),
  deployedAt: dateish.optional(),
});

const POPULATE = [
  { path: 'request', select: 'key title status type requester' },
  { path: 'project', select: 'name key' },
  { path: 'deployedBy', select: USER_FIELDS },
  { path: 'history.by', select: 'name' },
];

async function checkRequest(req, requestId, environment) {
  if (!requestId) {
    if (environment === 'PRODUCTION' && req.workspace.settings?.requireCmrForProduction) {
      throw new ApiError(400, 'Production deployments must be linked to an approved CMR');
    }
    return null;
  }
  const cmr = await Request.findOne({ _id: requestId, workspace: req.workspace._id, type: 'CMR' });
  if (!cmr) throw new ApiError(400, 'Linked CMR not found');
  if (['PENDING_APPROVAL', 'CHANGES_REQUESTED', 'REJECTED'].includes(cmr.status)) throw new ApiError(400, `CMR ${cmr.key} is not approved`);
  return cmr;
}

router.get('/', async (req, res) => {
  const q = req.query;
  const filter = { workspace: req.workspace._id };
  for (const f of ['environment', 'status', 'request', 'project', 'rollbackStatus']) if (q[f]) filter[f] = q[f];
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ key: rx }, { version: rx }, { service: rx }];
  }
  const p = paginate(q);
  const [items, total] = await Promise.all([
    Deployment.find(filter).sort('-createdAt').skip(p.skip).limit(p.limit).populate(POPULATE).lean(),
    Deployment.countDocuments(filter),
  ]);
  res.json(pageResult(items, total, p));
});

router.get('/:id', async (req, res) => {
  const deployment = await Deployment.findOne({ _id: req.params.id, workspace: req.workspace._id }).populate(POPULATE);
  if (!deployment) throw notFound('Deployment');
  res.json({ deployment });
});

router.post('/', canDeploy, validate(body), async (req, res) => {
  const cmr = await checkRequest(req, req.body.request, req.body.environment);
  const n = await nextSeq(`${req.workspace._id}:DEP`, 0);
  const status = req.body.status || 'PLANNED';
  const deployment = await Deployment.create({
    ...req.body,
    project: req.body.project || cmr?.project,
    service: req.body.service || cmr?.affectedService,
    workspace: req.workspace._id,
    key: `DEP-${n}`,
    deployedBy: req.user._id,
    deployedAt: req.body.deployedAt || (status === 'SUCCESS' ? new Date() : undefined),
    history: [{ status, rollbackStatus: req.body.rollbackStatus || 'NOT_REQUIRED', by: req.user._id, note: 'Deployment record created' }],
  });
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'DEPLOYMENT',
    entityId: deployment._id,
    entityKey: deployment.key,
    action: 'CREATED',
    message: `${req.user.name} recorded deployment ${deployment.key} (${deployment.version} → ${deployment.environment})${cmr ? ` for ${cmr.key}` : ''}`,
  });
  if (cmr) {
    await notify({
      users: [cmr.requester, cmr.reviewer],
      workspace: req.workspace._id,
      type: 'DEPLOYMENT',
      title: `Deployment ${deployment.key} recorded for ${cmr.key}`,
      message: `${deployment.version} → ${deployment.environment} (${deployment.status})`,
      link: `/requests/${cmr._id}`,
      actor: req.user._id,
    });
  }
  emitToWorkspace(req.workspace._id, 'deployment:changed', { id: String(deployment._id) });
  await deployment.populate(POPULATE);
  res.status(201).json({ deployment });
});

router.patch('/:id', canDeploy, validate(body.partial().extend({ note: z.string().max(1000).optional() })), async (req, res) => {
  const deployment = await Deployment.findOne({ _id: req.params.id, workspace: req.workspace._id });
  if (!deployment) throw notFound('Deployment');
  const { note, ...rest } = req.body;
  if (rest.request !== undefined || rest.environment) await checkRequest(req, rest.request ?? deployment.request, rest.environment ?? deployment.environment);
  const statusChanged = (rest.status && rest.status !== deployment.status) || (rest.rollbackStatus && rest.rollbackStatus !== deployment.rollbackStatus);
  Object.assign(deployment, rest);
  if (rest.status === 'SUCCESS' && !deployment.deployedAt) deployment.deployedAt = new Date();
  if (rest.status === 'ROLLED_BACK') deployment.rollbackStatus = 'ROLLED_BACK';
  if (statusChanged || note) deployment.history.push({ status: deployment.status, rollbackStatus: deployment.rollbackStatus, by: req.user._id, note });
  await deployment.save();
  await logActivity({
    workspace: req.workspace._id,
    actor: req.user._id,
    entityType: 'DEPLOYMENT',
    entityId: deployment._id,
    entityKey: deployment.key,
    action: statusChanged ? 'STATUS_CHANGED' : 'UPDATED',
    message: statusChanged
      ? `${req.user.name} set ${deployment.key} to ${deployment.status}${deployment.rollbackStatus !== 'NOT_REQUIRED' ? ` (rollback: ${deployment.rollbackStatus})` : ''}`
      : `${req.user.name} updated deployment ${deployment.key}`,
  });
  emitToWorkspace(req.workspace._id, 'deployment:changed', { id: String(deployment._id) });
  await deployment.populate(POPULATE);
  res.json({ deployment });
});

export default router;
