import { Router } from 'express';
import Issue from '../models/Issue.js';
import Project from '../models/Project.js';
import Request from '../models/Request.js';
import { escapeRegex } from '../utils/helpers.js';

const router = Router();

router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ issues: [], projects: [], requests: [] });
  const rx = new RegExp(escapeRegex(q), 'i');
  const ws = req.workspace._id;
  const [issues, projects, requests] = await Promise.all([
    Issue.find({ workspace: ws, $or: [{ key: rx }, { title: rx }] }).select('key title status type priority').sort('-updatedAt').limit(8).lean(),
    Project.find({ workspace: ws, $or: [{ key: rx }, { name: rx }] }).select('key name color archived').limit(5).lean(),
    Request.find({ workspace: ws, $or: [{ key: rx }, { title: rx }] }).select('key title status type').sort('-updatedAt').limit(6).lean(),
  ]);
  res.json({ issues, projects, requests });
});

export default router;
