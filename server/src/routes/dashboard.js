import { Router } from 'express';
import Project from '../models/Project.js';
import Issue from '../models/Issue.js';
import Sprint from '../models/Sprint.js';
import Request from '../models/Request.js';
import Deployment from '../models/Deployment.js';
import ActivityLog from '../models/ActivityLog.js';
import { USER_FIELDS } from '../utils/helpers.js';

const router = Router();
const groupCount = (Model, match, field) =>
  Model.aggregate([{ $match: match }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }, { $sort: { count: -1 } }]);
const toMap = (rows) => Object.fromEntries(rows.map((r) => [r._id ?? 'NONE', r.count]));

async function sprintProgress(workspaceId) {
  const sprints = await Sprint.find({ workspace: workspaceId, status: 'ACTIVE' }).populate('project', 'name key').lean();
  const rows = await Issue.aggregate([
    { $match: { sprint: { $in: sprints.map((s) => s._id) } } },
    {
      $group: {
        _id: '$sprint',
        total: { $sum: 1 },
        done: { $sum: { $cond: [{ $eq: ['$status', 'DONE'] }, 1, 0] } },
        points: { $sum: { $ifNull: ['$storyPoints', 0] } },
        donePoints: { $sum: { $cond: [{ $eq: ['$status', 'DONE'] }, { $ifNull: ['$storyPoints', 0] }, 0] } },
      },
    },
  ]);
  const map = Object.fromEntries(rows.map((r) => [String(r._id), r]));
  return sprints.map((s) => ({ ...s, stats: map[String(s._id)] || { total: 0, done: 0, points: 0, donePoints: 0 } }));
}

router.get('/manager', async (req, res) => {
  const ws = req.workspace._id;
  const now = new Date();
  const [projects, activeProjects, issueStatus, overdue, workload, sprints, requestStats, pendingApprovals, recent] = await Promise.all([
    Project.countDocuments({ workspace: ws, archived: false }),
    Project.countDocuments({ workspace: ws, archived: false, status: 'ACTIVE' }),
    groupCount(Issue, { workspace: ws }, 'status'),
    Issue.countDocuments({ workspace: ws, status: { $ne: 'DONE' }, dueDate: { $lt: now } }),
    Issue.aggregate([
      { $match: { workspace: ws, assignee: { $ne: null } } },
      {
        $group: {
          _id: '$assignee',
          open: { $sum: { $cond: [{ $ne: ['$status', 'DONE'] }, 1, 0] } },
          done: { $sum: { $cond: [{ $eq: ['$status', 'DONE'] }, 1, 0] } },
          points: { $sum: { $cond: [{ $ne: ['$status', 'DONE'] }, { $ifNull: ['$storyPoints', 0] }, 0] } },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1, avatar: 1 } }] } },
      { $unwind: '$user' },
      { $sort: { open: -1 } },
    ]),
    sprintProgress(ws),
    Request.aggregate([{ $match: { workspace: ws } }, { $group: { _id: { type: '$type', status: '$status' }, count: { $sum: 1 } } }]),
    Request.find({ workspace: ws, status: 'PENDING_APPROVAL' }).sort('createdAt').limit(6).populate('requester', USER_FIELDS).select('key title type priority environment createdAt requester').lean(),
    ActivityLog.find({ workspace: ws }).sort('-createdAt').limit(10).populate('actor', 'name avatar').lean(),
  ]);
  const statusMap = toMap(issueStatus);
  const total = Object.values(statusMap).reduce((a, b) => a + b, 0);
  const requests = {};
  for (const r of requestStats) {
    requests[r._id.type] ??= { total: 0, pending: 0, open: 0, closed: 0, rejected: 0 };
    const t = requests[r._id.type];
    t.total += r.count;
    if (r._id.status === 'PENDING_APPROVAL') t.pending += r.count;
    else if (r._id.status === 'CLOSED') t.closed += r.count;
    else if (r._id.status === 'REJECTED') t.rejected += r.count;
    else t.open += r.count;
  }
  res.json({
    totals: {
      projects,
      activeProjects,
      tickets: total,
      completed: statusMap.DONE || 0,
      pending: total - (statusMap.DONE || 0),
      overdue,
      pendingApprovals: Object.values(requests).reduce((a, t) => a + t.pending, 0),
    },
    issuesByStatus: statusMap,
    workload,
    sprints,
    requests,
    pendingApprovals,
    recent,
  });
});

router.get('/developer', async (req, res) => {
  const ws = req.workspace._id;
  const me = req.user._id;
  const now = new Date();
  const in7 = new Date(now.getTime() + 7 * 86_400_000);
  const [statusRows, upcoming, overdue, myTasks, myRequests, assignedRequests, sprints] = await Promise.all([
    groupCount(Issue, { workspace: ws, assignee: me }, 'status'),
    Issue.find({ workspace: ws, assignee: me, status: { $ne: 'DONE' }, dueDate: { $gte: now, $lte: in7 } })
      .sort('dueDate')
      .limit(8)
      .populate('project', 'key name')
      .lean(),
    Issue.countDocuments({ workspace: ws, assignee: me, status: { $ne: 'DONE' }, dueDate: { $lt: now } }),
    Issue.find({ workspace: ws, assignee: me, status: { $ne: 'DONE' } }).sort('-updatedAt').limit(10).populate('project', 'key name color').lean(),
    Request.find({ workspace: ws, requester: me }).sort('-updatedAt').limit(8).select('key title type status priority updatedAt').lean(),
    Request.find({ workspace: ws, assignee: me, status: { $in: ['APPROVED', 'IN_PROGRESS', 'VERIFICATION'] } })
      .sort('-updatedAt')
      .limit(8)
      .select('key title type status priority updatedAt')
      .lean(),
    sprintProgress(ws),
  ]);
  const s = toMap(statusRows);
  const total = Object.values(s).reduce((a, b) => a + b, 0);
  res.json({
    totals: { assigned: total, pending: total - (s.DONE || 0), completed: s.DONE || 0, overdue, inProgress: s.IN_PROGRESS || 0 },
    issuesByStatus: s,
    upcoming,
    myTasks,
    myRequests,
    assignedRequests,
    sprints,
  });
});

router.get('/analytics', async (req, res) => {
  const ws = req.workspace._id;
  const days = Math.min(90, Math.max(7, parseInt(req.query.days, 10) || 30));
  const since = new Date(Date.now() - days * 86_400_000);
  since.setHours(0, 0, 0, 0);
  const dayFmt = { $dateToString: { format: '%Y-%m-%d', date: '$d', timezone: req.workspace.settings?.timezone || 'UTC' } };

  const [[issueFacets], created, completed, workload, reqType, reqStatus, velocity, deployEnv, deployStatus, requestTurnaround] =
    await Promise.all([
      Issue.aggregate([
        { $match: { workspace: ws } },
        {
          $facet: {
            byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
            byType: [{ $group: { _id: '$type', count: { $sum: 1 } } }],
            byPriority: [{ $group: { _id: '$priority', count: { $sum: 1 } } }],
          },
        },
      ]),
      Issue.aggregate([{ $match: { workspace: ws, createdAt: { $gte: since } } }, { $set: { d: '$createdAt' } }, { $group: { _id: dayFmt, count: { $sum: 1 } } }]),
      Issue.aggregate([{ $match: { workspace: ws, completedAt: { $gte: since } } }, { $set: { d: '$completedAt' } }, { $group: { _id: dayFmt, count: { $sum: 1 } } }]),
      Issue.aggregate([
        { $match: { workspace: ws, assignee: { $ne: null } } },
        {
          $group: {
            _id: '$assignee',
            todo: { $sum: { $cond: [{ $eq: ['$status', 'TODO'] }, 1, 0] } },
            inProgress: { $sum: { $cond: [{ $in: ['$status', ['IN_PROGRESS', 'CODE_REVIEW', 'TESTING']] }, 1, 0] } },
            done: { $sum: { $cond: [{ $eq: ['$status', 'DONE'] }, 1, 0] } },
          },
        },
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1 } }] } },
        { $unwind: '$user' },
        { $project: { name: '$user.name', todo: 1, inProgress: 1, done: 1 } },
      ]),
      groupCount(Request, { workspace: ws }, 'type'),
      groupCount(Request, { workspace: ws }, 'status'),
      Sprint.find({ workspace: ws, status: 'COMPLETED' }).sort('-completedAt').limit(8).populate('project', 'key').select('name summary completedAt project').lean(),
      groupCount(Deployment, { workspace: ws }, 'environment'),
      groupCount(Deployment, { workspace: ws }, 'status'),
      Request.aggregate([
        { $match: { workspace: ws, decidedAt: { $ne: null } } },
        { $group: { _id: '$type', avgHours: { $avg: { $divide: [{ $subtract: ['$decidedAt', '$createdAt'] }, 3_600_000] } } } },
      ]),
    ]);

  const createdMap = toMap(created);
  const completedMap = toMap(completed);
  const trend = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000).toLocaleDateString('en-CA', { timeZone: req.workspace.settings?.timezone || 'UTC' });
    trend.push({ date: d, created: createdMap[d] || 0, completed: completedMap[d] || 0 });
  }
  res.json({
    issues: { byStatus: toMap(issueFacets.byStatus), byType: toMap(issueFacets.byType), byPriority: toMap(issueFacets.byPriority), trend },
    workload,
    requests: { byType: toMap(reqType), byStatus: toMap(reqStatus), turnaround: requestTurnaround },
    velocity: velocity.reverse().map((s) => ({
      name: `${s.project?.key ?? ''} ${s.name}`.trim(),
      committed: s.summary?.totalPoints || 0,
      completed: s.summary?.completedPoints || 0,
    })),
    deployments: { byEnvironment: toMap(deployEnv), byStatus: toMap(deployStatus) },
  });
});

export default router;
