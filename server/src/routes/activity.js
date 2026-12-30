import { Router } from 'express';
import ActivityLog from '../models/ActivityLog.js';
import { escapeRegex, paginate, pageResult } from '../utils/helpers.js';

const router = Router();

router.get('/', async (req, res) => {
  const q = req.query;
  const filter = { workspace: req.workspace._id };
  if (q.entityType) filter.entityType = q.entityType;
  if (q.entityId) filter.entityId = q.entityId;
  if (q.actor) filter.actor = q.actor === 'me' ? req.user._id : q.actor;
  if (q.action) filter.action = q.action;
  if (q.decisions === 'true') filter['meta.decision'] = true;
  if (q.from || q.to) {
    filter.createdAt = {};
    if (q.from) filter.createdAt.$gte = new Date(q.from);
    if (q.to) filter.createdAt.$lte = new Date(new Date(q.to).getTime() + 86_399_999);
  }
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ message: rx }, { entityKey: rx }];
  }
  const p = paginate(q);
  const [items, total] = await Promise.all([
    ActivityLog.find(filter).sort({ createdAt: q.sort === 'oldest' ? 1 : -1 }).skip(p.skip).limit(p.limit).populate('actor', 'name avatar email').lean(),
    ActivityLog.countDocuments(filter),
  ]);
  res.json(pageResult(items, total, p));
});

export default router;
