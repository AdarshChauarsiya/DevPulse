import { Router } from 'express';
import Notification from '../models/Notification.js';
import { paginate, pageResult } from '../utils/helpers.js';

const router = Router();

router.get('/', async (req, res) => {
  const filter = { user: req.user._id, workspace: req.workspace._id };
  if (req.query.unread === 'true') filter.read = false;
  if (req.query.type) filter.type = new RegExp(`^${req.query.type.replace(/[^A-Z_]/g, '')}`);
  const p = paginate(req.query);
  const [items, total, unread] = await Promise.all([
    Notification.find(filter).sort('-createdAt').skip(p.skip).limit(p.limit).populate('actor', 'name avatar').lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: req.user._id, workspace: req.workspace._id, read: false }),
  ]);
  res.json({ ...pageResult(items, total, p), unread });
});

router.get('/unread-count', async (req, res) => {
  res.json({ unread: await Notification.countDocuments({ user: req.user._id, workspace: req.workspace._id, read: false }) });
});

router.patch('/:id/read', async (req, res) => {
  await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { read: true });
  res.json({ message: 'Marked as read' });
});

router.post('/read-all', async (req, res) => {
  const r = await Notification.updateMany({ user: req.user._id, workspace: req.workspace._id, read: false }, { read: true });
  res.json({ updated: r.modifiedCount });
});

router.delete('/:id', async (req, res) => {
  await Notification.deleteOne({ _id: req.params.id, user: req.user._id });
  res.json({ message: 'Deleted' });
});

export default router;
