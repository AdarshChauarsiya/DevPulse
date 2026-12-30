import { Router } from 'express';
import Request from '../models/Request.js';
import { requireRole } from '../middleware/auth.js';
import { paginate, pageResult } from '../utils/helpers.js';
import { REQUEST_POPULATE } from './requests.js';

const router = Router();
router.use(requireRole('ADMIN', 'MANAGER'));

const TABS = {
  pending: { status: 'PENDING_APPROVAL' },
  approved: { status: { $in: ['APPROVED', 'IN_PROGRESS', 'VERIFICATION', 'VERIFIED', 'CLOSED'] } },
  rejected: { status: 'REJECTED' },
  changes: { status: 'CHANGES_REQUESTED' },
};

router.get('/summary', async (req, res) => {
  const ws = req.workspace._id;
  const [byStatusType, myDecisions] = await Promise.all([
    Request.aggregate([{ $match: { workspace: ws } }, { $group: { _id: { status: '$status', type: '$type' }, count: { $sum: 1 } } }]),
    Request.aggregate([
      { $match: { workspace: ws } },
      { $unwind: '$timeline' },
      { $match: { 'timeline.isDecision': true, 'timeline.by': req.user._id } },
      { $count: 'count' },
    ]),
  ]);
  const count = (pred) => byStatusType.filter(pred).reduce((s, r) => s + r.count, 0);
  const approvedStatuses = TABS.approved.status.$in;
  res.json({
    pending: count((r) => r._id.status === 'PENDING_APPROVAL'),
    approved: count((r) => approvedStatuses.includes(r._id.status)),
    rejected: count((r) => r._id.status === 'REJECTED'),
    changes: count((r) => r._id.status === 'CHANGES_REQUESTED'),
    pendingByType: {
      CMR: count((r) => r._id.status === 'PENDING_APPROVAL' && r._id.type === 'CMR'),
      MCR: count((r) => r._id.status === 'PENDING_APPROVAL' && r._id.type === 'MCR'),
      INFRA: count((r) => r._id.status === 'PENDING_APPROVAL' && r._id.type === 'INFRA'),
    },
    myDecisions: myDecisions[0]?.count || 0,
  });
});

router.get('/', async (req, res) => {
  const filter = { workspace: req.workspace._id, ...(TABS[req.query.tab] || TABS.pending) };
  if (req.query.type) filter.type = req.query.type;
  if (req.query.priority) filter.priority = req.query.priority;
  const p = paginate(req.query);
  const [items, total] = await Promise.all([
    Request.find(filter)
      .select('-implementationPlan -rollbackPlan -testingPlan')
      .sort({ createdAt: req.query.tab === 'pending' || !req.query.tab ? 1 : -1 })
      .skip(p.skip)
      .limit(p.limit)
      .populate(REQUEST_POPULATE)
      .populate('timeline.by', 'name')
      .lean(),
    Request.countDocuments(filter),
  ]);
  res.json(
    pageResult(
      items.map((r) => ({ ...r, lastDecision: [...r.timeline].reverse().find((t) => t.isDecision) || null, timeline: undefined })),
      total,
      p
    )
  );
});

/** Permanent approval history: every decision ever made, newest first. */
router.get('/history', async (req, res) => {
  const p = paginate(req.query);
  const match = { 'timeline.isDecision': true };
  if (req.query.type) match.type = req.query.type;
  const pipeline = [
    { $match: { workspace: req.workspace._id } },
    { $unwind: '$timeline' },
    { $match: match },
    { $sort: { 'timeline.at': -1 } },
  ];
  const [items, totalRow] = await Promise.all([
    Request.aggregate([
      ...pipeline,
      { $skip: p.skip },
      { $limit: p.limit },
      { $lookup: { from: 'users', localField: 'timeline.by', foreignField: '_id', as: 'by', pipeline: [{ $project: { name: 1, avatar: 1 } }] } },
      { $lookup: { from: 'users', localField: 'requester', foreignField: '_id', as: 'requester', pipeline: [{ $project: { name: 1, avatar: 1 } }] } },
      {
        $project: {
          requestId: '$_id',
          key: 1,
          type: 1,
          title: 1,
          status: 1,
          action: '$timeline.action',
          comment: '$timeline.comment',
          role: '$timeline.role',
          at: '$timeline.at',
          by: { $first: '$by' },
          requester: { $first: '$requester' },
        },
      },
    ]),
    Request.aggregate([...pipeline, { $count: 'count' }]),
  ]);
  res.json(pageResult(items, totalRow[0]?.count || 0, p));
});

export default router;
