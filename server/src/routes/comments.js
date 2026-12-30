import { Router } from 'express';
import { z } from 'zod';
import Comment from '../models/Comment.js';
import Issue from '../models/Issue.js';
import Request from '../models/Request.js';
import { validate } from '../middleware/validate.js';
import { ApiError, forbidden, notFound } from '../utils/ApiError.js';
import { sameId, USER_FIELDS } from '../utils/helpers.js';
import { logActivity } from '../utils/activity.js';
import { notify } from '../utils/notify.js';
import { emitToWorkspace } from '../socket.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

async function loadEntity(req, entityType, entityId) {
  const Model = entityType === 'ISSUE' ? Issue : Request;
  const entity = await Model.findOne({ _id: entityId, workspace: req.workspace._id });
  if (!entity) throw notFound(entityType === 'ISSUE' ? 'Ticket' : 'Request');
  return entity;
}

const linkFor = (type, entity) => (type === 'ISSUE' ? `/issues/${entity.key}` : `/requests/${entity._id}`);

router.get('/', async (req, res) => {
  const { entityType, entityId } = req.query;
  if (!['ISSUE', 'REQUEST'].includes(entityType) || !entityId) throw new ApiError(400, 'entityType and entityId are required');
  await loadEntity(req, entityType, entityId);
  const comments = await Comment.find({ workspace: req.workspace._id, entityType, entityId })
    .sort('createdAt')
    .populate('author', USER_FIELDS)
    .lean();
  res.json({ comments });
});

router.post(
  '/',
  validate(
    z.object({
      entityType: z.enum(['ISSUE', 'REQUEST']),
      entityId: objectId,
      body: z.string().trim().min(1, 'Comment cannot be empty').max(10000),
      mentions: z.array(objectId).max(20).default([]),
    })
  ),
  async (req, res) => {
    const { entityType, entityId, body } = req.body;
    const entity = await loadEntity(req, entityType, entityId);
    const memberIds = new Set(req.workspace.members.map((m) => String(m.user)));
    const mentions = req.body.mentions.filter((id) => memberIds.has(id));
    const comment = await Comment.create({ workspace: req.workspace._id, entityType, entityId, body, mentions, author: req.user._id });
    await comment.populate('author', USER_FIELDS);

    const link = linkFor(entityType, entity);
    const watchers = entityType === 'ISSUE' ? [entity.assignee, entity.reporter] : [entity.requester, entity.assignee, entity.reviewer];
    const mentionSet = new Set(mentions);
    await notify({
      users: watchers.filter((w) => w && !mentionSet.has(String(w))),
      workspace: req.workspace._id,
      type: 'NEW_COMMENT',
      title: `${req.user.name} commented on ${entity.key}`,
      message: body.slice(0, 140),
      link,
      actor: req.user._id,
    });
    await notify({
      users: mentions,
      workspace: req.workspace._id,
      type: 'MENTION',
      title: `${req.user.name} mentioned you on ${entity.key}`,
      message: body.slice(0, 140),
      link,
      actor: req.user._id,
    });
    await logActivity({
      workspace: req.workspace._id,
      actor: req.user._id,
      entityType,
      entityId: entity._id,
      entityKey: entity.key,
      action: 'COMMENTED',
      message: `${req.user.name} added a comment`,
    });
    emitToWorkspace(req.workspace._id, 'comment:changed', { entityType, entityId: String(entityId) });
    res.status(201).json({ comment });
  }
);

router.patch('/:id', validate(z.object({ body: z.string().trim().min(1).max(10000) })), async (req, res) => {
  const comment = await Comment.findOne({ _id: req.params.id, workspace: req.workspace._id });
  if (!comment) throw notFound('Comment');
  if (!sameId(comment.author, req.user)) throw forbidden('You can only edit your own comments');
  comment.body = req.body.body;
  comment.edited = true;
  await comment.save();
  await comment.populate('author', USER_FIELDS);
  emitToWorkspace(req.workspace._id, 'comment:changed', { entityType: comment.entityType, entityId: String(comment.entityId) });
  res.json({ comment });
});

router.delete('/:id', async (req, res) => {
  const comment = await Comment.findOne({ _id: req.params.id, workspace: req.workspace._id });
  if (!comment) throw notFound('Comment');
  if (!sameId(comment.author, req.user) && req.role !== 'ADMIN') throw forbidden('You can only delete your own comments');
  await comment.deleteOne();
  emitToWorkspace(req.workspace._id, 'comment:changed', { entityType: comment.entityType, entityId: String(comment.entityId) });
  res.json({ message: 'Comment deleted' });
});

export default router;
