import mongoose from 'mongoose';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import Project from '../models/Project.js';
import Issue from '../models/Issue.js';
import Sprint from '../models/Sprint.js';
import Comment from '../models/Comment.js';
import Request from '../models/Request.js';
import Deployment from '../models/Deployment.js';
import Notification from '../models/Notification.js';
import ActivityLog from '../models/ActivityLog.js';
import Counter from '../models/Counter.js';
import Invitation from '../models/Invitation.js';

export const DEMO_PASSWORD = 'Password@123';
const DAY = 86_400_000;
const ago = (d, h = 0) => new Date(Date.now() - d * DAY - h * 3_600_000);
const ahead = (d) => new Date(Date.now() + d * DAY);

export async function seed({ reset = false } = {}) {
  if (reset) {
    // Drop collections directly (activity logs are immutable through the model API).
    for (const name of Object.keys(mongoose.connection.collections)) await mongoose.connection.collections[name].deleteMany({});
    console.log('[seed] Cleared existing data');
  }

  const people = [
    { key: 'priya', name: 'Priya Sharma', email: 'admin@teamflow.dev', title: 'Platform Admin', role: 'ADMIN' },
    { key: 'adarsh', name: 'Adarsh Chaurasiya', email: 'manager@teamflow.dev', title: 'Engineering Manager', role: 'MANAGER' },
    { key: 'rahul', name: 'Rahul Verma', email: 'dev@teamflow.dev', title: 'Senior Backend Developer', role: 'DEVELOPER' },
    { key: 'neha', name: 'Neha Gupta', email: 'neha@teamflow.dev', title: 'Frontend Developer', role: 'DEVELOPER' },
    { key: 'sneha', name: 'Sneha Iyer', email: 'qa@teamflow.dev', title: 'QA Engineer', role: 'QA' },
    { key: 'vikram', name: 'Vikram Singh', email: 'devops@teamflow.dev', title: 'DevOps Engineer', role: 'DEVOPS' },
  ];
  const u = {};
  for (const p of people) u[p.key] = await User.create({ name: p.name, email: p.email, password: DEMO_PASSWORD, title: p.title, lastLoginAt: ago(0, 2) });

  const ws = await Workspace.create({
    name: 'Rupeek Engineering Team',
    description: 'Demo workspace for TeamFlow – projects, sprints, CMRs, infra requests and approvals.',
    owner: u.priya._id,
    members: people.map((p) => ({ user: u[p.key]._id, role: p.role, joinedAt: ago(40) })),
  });
  const W = ws._id;
  const logs = [];
  const log = (actor, entityType, entity, action, message, at, meta) =>
    logs.push({ workspace: W, actor: actor._id, entityType, entityId: entity._id, entityKey: entity.key, action, message, meta, createdAt: at });

  log(u.priya, 'WORKSPACE', ws, 'CREATED', `Priya Sharma created workspace "${ws.name}"`, ago(40));

  // ---------- Projects ----------
  const projDefs = [
    { key: 'TEAM', name: 'Customer Platform', color: '#6366f1', lead: u.adarsh, members: ['adarsh', 'rahul', 'neha', 'sneha'], status: 'ACTIVE', priority: 'HIGH', start: 30, end: 45, desc: 'Customer-facing web & mobile APIs: authentication, loan dashboard and payments.' },
    { key: 'DEV', name: 'Developer Experience', color: '#10b981', lead: u.rahul, members: ['adarsh', 'rahul', 'neha', 'vikram'], status: 'ACTIVE', priority: 'MEDIUM', start: 20, end: 60, desc: 'Internal tooling, CI pipelines, shared libraries and code quality.' },
    { key: 'INFRA', name: 'Infrastructure Modernisation', color: '#f59e0b', lead: u.vikram, members: ['adarsh', 'vikram', 'rahul', 'priya'], status: 'PLANNING', priority: 'CRITICAL', start: 5, end: 90, desc: 'Move services to containers, harden networking, and improve observability.' },
  ];
  const projects = {};
  for (const d of projDefs) {
    projects[d.key] = await Project.create({
      workspace: W,
      key: d.key,
      name: d.name,
      description: d.desc,
      color: d.color,
      lead: d.lead._id,
      members: d.members.map((k) => u[k]._id),
      status: d.status,
      priority: d.priority,
      startDate: ago(d.start),
      deadline: ahead(d.end),
      createdBy: u.adarsh._id,
      issueCounter: 100,
    });
    log(u.adarsh, 'PROJECT', projects[d.key], 'CREATED', `Adarsh Chaurasiya created project ${d.key} – ${d.name}`, ago(d.start));
  }

  // ---------- Sprints ----------
  const sprintDone = await Sprint.create({
    workspace: W, project: projects.TEAM._id, name: 'Sprint 1', goal: 'Authentication foundation', status: 'COMPLETED',
    startDate: ago(28), endDate: ago(14), startedAt: ago(28), completedAt: ago(14), createdBy: u.adarsh._id,
    summary: { totalIssues: 6, completedIssues: 5, totalPoints: 21, completedPoints: 18, carriedOver: 1 },
  });
  const sprintActive = await Sprint.create({
    workspace: W, project: projects.TEAM._id, name: 'Sprint 2', goal: 'Loan dashboard & payment reminders', status: 'ACTIVE',
    startDate: ago(7), endDate: ahead(7), startedAt: ago(7), createdBy: u.adarsh._id,
  });
  const sprintNext = await Sprint.create({
    workspace: W, project: projects.TEAM._id, name: 'Sprint 3', goal: 'Notifications & polish', status: 'PLANNED',
    startDate: ahead(7), endDate: ahead(21), createdBy: u.adarsh._id,
  });
  const devSprint = await Sprint.create({
    workspace: W, project: projects.DEV._id, name: 'DX Sprint 4', goal: 'Faster CI', status: 'ACTIVE',
    startDate: ago(4), endDate: ahead(10), startedAt: ago(4), createdBy: u.rahul._id,
  });
  for (const s of [sprintDone, sprintActive, devSprint]) log(u.adarsh, 'SPRINT', { _id: s._id, key: s.name }, 'STARTED', `Adarsh Chaurasiya started sprint "${s.name}"`, s.startedAt);
  log(u.adarsh, 'SPRINT', { _id: sprintDone._id, key: sprintDone.name }, 'COMPLETED', 'Adarsh Chaurasiya completed sprint "Sprint 1" (5/6 tickets, 18/21 pts)', ago(14));

  // ---------- Issues ----------
  const issueDefs = [
    // project, type, title, status, priority, assignee, reporter, points, sprint, due(+days), labels, createdDaysAgo
    ['TEAM', 'EPIC', 'Customer authentication revamp', 'IN_PROGRESS', 'HIGH', 'adarsh', 'adarsh', null, null, 30, ['auth'], 30],
    ['TEAM', 'STORY', 'Implement Login API', 'DONE', 'HIGH', 'rahul', 'adarsh', 5, sprintDone, -15, ['backend', 'auth'], 28],
    ['TEAM', 'TASK', 'JWT refresh token rotation', 'DONE', 'HIGH', 'rahul', 'adarsh', 3, sprintDone, -16, ['backend', 'security'], 27],
    ['TEAM', 'STORY', 'Login & signup screens', 'DONE', 'MEDIUM', 'neha', 'adarsh', 5, sprintDone, -14, ['frontend'], 27],
    ['TEAM', 'BUG', 'OTP not delivered for +91 numbers starting with 6', 'DONE', 'CRITICAL', 'rahul', 'sneha', 2, sprintDone, -18, ['bug', 'sms'], 22],
    ['TEAM', 'TASK', 'Password reset flow', 'DONE', 'MEDIUM', 'neha', 'adarsh', 3, sprintDone, -14, ['frontend', 'auth'], 26],
    ['TEAM', 'STORY', 'Loan dashboard summary cards', 'CODE_REVIEW', 'HIGH', 'neha', 'adarsh', 5, sprintActive, 3, ['frontend', 'dashboard'], 9],
    ['TEAM', 'STORY', 'Payment reminder scheduler', 'IN_PROGRESS', 'HIGH', 'rahul', 'adarsh', 8, sprintActive, 5, ['backend', 'cron'], 9],
    ['TEAM', 'TASK', 'Loan details API pagination', 'TESTING', 'MEDIUM', 'rahul', 'adarsh', 3, sprintActive, 1, ['backend'], 8],
    ['TEAM', 'BUG', 'Dashboard shows stale EMI amount after payment', 'TODO', 'CRITICAL', 'rahul', 'sneha', 3, sprintActive, -1, ['bug', 'dashboard'], 5],
    ['TEAM', 'TASK', 'E2E tests for login journey', 'IN_PROGRESS', 'MEDIUM', 'sneha', 'adarsh', 3, sprintActive, 4, ['qa'], 7],
    ['TEAM', 'TASK', 'Accessibility audit of dashboard', 'TODO', 'LOW', 'neha', 'adarsh', 2, sprintActive, 6, ['frontend', 'a11y'], 6],
    ['TEAM', 'STORY', 'Rate-limit login attempts', 'DONE', 'HIGH', 'rahul', 'adarsh', 3, sprintActive, -2, ['security'], 8],
    ['TEAM', 'STORY', 'Push notification preferences', 'TODO', 'MEDIUM', null, 'adarsh', 5, sprintNext, 18, ['mobile'], 3],
    ['TEAM', 'TASK', 'Add analytics events to onboarding', 'TODO', 'LOW', null, 'neha', 2, null, null, ['analytics'], 2],
    ['TEAM', 'BUG', 'Session expires during long KYC upload', 'TODO', 'HIGH', null, 'sneha', null, null, 10, ['bug'], 1],
    ['DEV', 'STORY', 'Parallelise CI test jobs', 'IN_PROGRESS', 'HIGH', 'vikram', 'rahul', 5, devSprint, 6, ['ci'], 5],
    ['DEV', 'TASK', 'Shared ESLint config package', 'DONE', 'MEDIUM', 'neha', 'rahul', 2, devSprint, -1, ['tooling'], 6],
    ['DEV', 'TASK', 'Cache node_modules in pipeline', 'CODE_REVIEW', 'MEDIUM', 'vikram', 'rahul', 3, devSprint, 3, ['ci'], 4],
    ['DEV', 'BUG', 'Flaky integration test in payments module', 'TODO', 'HIGH', 'sneha', 'rahul', 2, devSprint, 2, ['flaky'], 3],
    ['DEV', 'TASK', 'Document local setup in README', 'TODO', 'LOW', 'rahul', 'rahul', 1, null, 12, ['docs'], 2],
    ['INFRA', 'EPIC', 'Containerise core services', 'TODO', 'CRITICAL', 'vikram', 'vikram', null, null, 60, ['docker'], 5],
    ['INFRA', 'TASK', 'Dockerfile for auth-service', 'IN_PROGRESS', 'HIGH', 'vikram', 'vikram', 3, null, 8, ['docker'], 4],
    ['INFRA', 'TASK', 'Set up centralised logging', 'TODO', 'HIGH', 'vikram', 'adarsh', 5, null, 15, ['observability'], 3],
    ['INFRA', 'CMR', 'Upgrade production MongoDB to 7.0', 'TODO', 'CRITICAL', 'vikram', 'vikram', 5, null, 9, ['database'], 2],
  ];

  const issues = [];
  const orderCounter = {};
  for (const [pk, type, title, status, priority, a, r, points, sprint, due, labels, createdDays] of issueDefs) {
    const project = projects[pk];
    project.issueCounter += 1;
    const key = `${pk}-${project.issueCounter}`;
    const oc = `${pk}:${status}`;
    orderCounter[oc] = (orderCounter[oc] || 0) + 1000;
    const createdAt = ago(createdDays);
    const issue = await Issue.create({
      workspace: W, project: project._id, key, number: project.issueCounter, type, title, status, priority,
      assignee: a ? u[a]._id : null, reporter: u[r]._id, storyPoints: points ?? undefined, sprint: sprint?._id ?? null,
      dueDate: due === null ? undefined : ahead(due), labels, order: orderCounter[oc],
      description: `**${title}**\n\nAcceptance criteria:\n- Works for all supported customers\n- Covered by automated tests\n- Reviewed by at least one engineer`,
      completedAt: status === 'DONE' ? ago(Math.max(0, createdDays - 6)) : undefined,
      overdueNotified: due !== null && due < 0, dueSoonNotified: due !== null && due < 2,
      createdAt, updatedAt: ago(Math.max(0, createdDays - 3)),
    });
    issues.push(issue);
    log(u[r], 'ISSUE', issue, 'CREATED', `Ticket created by ${u[r].name}`, createdAt);
    if (a) log(u[r], 'ISSUE', issue, 'ASSIGNED', `Assigned to ${u[a].name}`, new Date(createdAt.getTime() + 15 * 60_000));
    if (status !== 'TODO') log(u[a || r], 'ISSUE', issue, 'STATUS_CHANGED', `Status changed to ${status.replace('_', ' ')}`, new Date(createdAt.getTime() + 90 * 60_000), { from: 'TODO', to: status });
  }
  for (const p of Object.values(projects)) await p.save();

  const byKey = Object.fromEntries(issues.map((i) => [i.key, i]));
  // parent / child + links
  const epic = byKey['TEAM-101'];
  await Issue.updateMany({ key: { $in: ['TEAM-102', 'TEAM-103', 'TEAM-104', 'TEAM-106', 'TEAM-113'] }, workspace: W }, { parent: epic._id });
  await Issue.updateMany({ key: { $in: ['INFRA-102', 'INFRA-103'] }, workspace: W }, { parent: byKey['INFRA-101']._id });
  await Issue.updateOne({ _id: byKey['TEAM-110']._id }, { links: [{ type: 'RELATES_TO', issue: byKey['TEAM-107']._id }] });
  await Issue.updateOne({ _id: byKey['TEAM-107']._id }, { links: [{ type: 'RELATES_TO', issue: byKey['TEAM-110']._id }] });
  await Issue.updateOne({ _id: byKey['TEAM-108']._id }, { links: [{ type: 'BLOCKS', issue: byKey['TEAM-114']._id }] });
  await Issue.updateOne({ _id: byKey['TEAM-114']._id }, { links: [{ type: 'IS_BLOCKED_BY', issue: byKey['TEAM-108']._id }] });

  // ---------- Comments ----------
  const commentDefs = [
    ['TEAM-102', 'adarsh', 'Please make sure we return consistent error codes for invalid credentials.', 27],
    ['TEAM-102', 'rahul', 'Done – using 401 with a generic message so we do not leak which field was wrong.', 26],
    ['TEAM-110', 'sneha', 'Reproducible on Android after paying via UPI. Cache is not invalidated.', 4],
    ['TEAM-110', 'rahul', 'Looks like the dashboard query is cached for 10 minutes. Will add invalidation on payment webhook.', 3],
    ['TEAM-108', 'adarsh', '@Rahul Verma let us keep the schedule configurable – we will need a MCR to tune it in prod.', 2],
    ['DEV-101', 'rahul', 'Splitting by test file timing should get us under 8 minutes.', 2],
  ];
  for (const [key, who, body, d] of commentDefs) {
    const issue = byKey[key];
    await Comment.create({
      workspace: W, entityType: 'ISSUE', entityId: issue._id, author: u[who]._id, body,
      mentions: body.includes('@Rahul') ? [u.rahul._id] : [], createdAt: ago(d), updatedAt: ago(d),
    });
    log(u[who], 'ISSUE', issue, 'COMMENTED', `${u[who].name} added a comment`, ago(d));
  }

  // ---------- Requests ----------
  const seqs = { CMR: 1000, INFRA: 2000, MCR: 3000 };
  const reqs = {};
  async function makeRequest(name, data, steps) {
    seqs[data.type] += 1;
    const prefix = data.type === 'INFRA' ? 'INF' : data.type;
    const createdAt = steps[0].at;
    const timeline = [{ action: 'submitted', toStatus: 'PENDING_APPROVAL', by: data.requester, role: 'DEVELOPER', comment: 'Request submitted for approval', at: createdAt }];
    let status = 'PENDING_APPROVAL';
    let decidedAt;
    let closedAt;
    const r = { _id: new mongoose.Types.ObjectId(), key: `${prefix}-${seqs[data.type]}` };
    log({ _id: data.requester }, 'REQUEST', r, 'SUBMITTED', `${people.find((p) => String(u[p.key]._id) === String(data.requester)).name} submitted ${r.key}`, createdAt, { type: data.type });
    for (const s of steps.slice(1)) {
      const decision = ['approve', 'reject', 'request_changes'].includes(s.action);
      timeline.push({ action: s.action, fromStatus: status, toStatus: s.to, by: s.by._id, role: s.role, comment: s.comment || '', isDecision: decision, at: s.at });
      if (decision) decidedAt = s.at;
      if (s.to === 'CLOSED') closedAt = s.at;
      log(s.by, 'REQUEST', r, s.action.toUpperCase(), `${s.by.name} ${s.verb} ${r.key}${s.comment ? `: "${s.comment}"` : ''}`, s.at, { from: status, to: s.to, decision, type: data.type });
      status = s.to;
    }
    reqs[name] = await Request.create({
      _id: r._id, workspace: W, number: seqs[data.type], key: r.key, status, timeline, decidedAt, closedAt, createdAt, updatedAt: steps.at(-1).at, ...data,
    });
  }

  await makeRequest('cmrPayment', {
    type: 'CMR', title: 'Release payment reminder scheduler to production', requester: u.rahul._id, reviewer: u.adarsh._id, assignee: u.rahul._id,
    project: projects.TEAM._id, category: 'FEATURE_RELEASE', environment: 'PRODUCTION', priority: 'HIGH', riskLevel: 'MEDIUM', impactLevel: 'HIGH',
    affectedService: 'notification-service', description: 'Deploy the new cron-based payment reminder scheduler that sends SMS/push reminders 3 days before EMI due date.',
    justification: 'Reduces missed EMI payments; expected 8% reduction in overdue accounts.',
    implementationPlan: '1. Deploy notification-service v2.4.0 via pipeline\n2. Enable feature flag payment_reminders for 10% users\n3. Ramp to 100% over 48h',
    rollbackPlan: 'Disable feature flag; redeploy v2.3.2 if needed (5 minutes).', testingPlan: 'Regression suite on staging + manual verification of SMS templates by QA.',
    requestedDate: ahead(2), linkedIssues: [byKey['TEAM-108']._id],
  }, [
    { at: ago(3) },
    { action: 'approve', to: 'APPROVED', by: u.adarsh, role: 'MANAGER', verb: 'approved', comment: 'Looks good. Ramp carefully and monitor SMS gateway errors.', at: ago(2, 20) },
    { action: 'start', to: 'IN_PROGRESS', by: u.rahul, role: 'DEVELOPER', verb: 'started implementing', at: ago(1) },
    { action: 'submit_verification', to: 'VERIFICATION', by: u.rahul, role: 'DEVELOPER', verb: 'marked as implemented', at: ago(0, 5) },
  ]);
  await makeRequest('cmrMongo', {
    type: 'CMR', title: 'Upgrade production MongoDB cluster to 7.0', requester: u.vikram._id, project: projects.INFRA._id,
    category: 'DATABASE', environment: 'PRODUCTION', priority: 'CRITICAL', riskLevel: 'HIGH', impactLevel: 'CRITICAL', affectedService: 'mongodb-prod-cluster',
    description: 'Rolling upgrade of the 3-node replica set from 6.0 to 7.0.', justification: '6.0 reaches end of life; 7.0 brings query performance improvements.',
    implementationPlan: 'Rolling upgrade secondaries first, step down primary, upgrade, set FCV after 48h.', rollbackPlan: 'Keep FCV at 6.0 for 48h which allows binary downgrade.',
    testingPlan: 'Full regression on staging cluster upgraded last week.', requestedDate: ahead(9), linkedIssues: [byKey['INFRA-104']._id],
  }, [{ at: ago(0, 6) }]);
  await makeRequest('cmrLogin', {
    type: 'CMR', title: 'Enable login rate limiting in production', requester: u.rahul._id, reviewer: u.adarsh._id, assignee: u.rahul._id, project: projects.TEAM._id,
    category: 'SECURITY_PATCH', environment: 'PRODUCTION', priority: 'HIGH', riskLevel: 'LOW', impactLevel: 'MEDIUM', affectedService: 'auth-service',
    description: 'Limit login attempts to 5 per minute per IP/account.', justification: 'Mitigates credential stuffing attacks seen last month.',
    implementationPlan: 'Deploy auth-service v1.8.0.', rollbackPlan: 'Redeploy v1.7.4.', testingPlan: 'Load test + QA verification on staging.',
    requestedDate: ago(5), deploymentNotes: 'Deployed during low-traffic window 02:00 IST.', linkedIssues: [byKey['TEAM-113']._id],
  }, [
    { at: ago(9) },
    { action: 'approve', to: 'APPROVED', by: u.adarsh, role: 'MANAGER', verb: 'approved', comment: 'Approved for the Tuesday window.', at: ago(8) },
    { action: 'start', to: 'IN_PROGRESS', by: u.rahul, role: 'DEVELOPER', verb: 'started implementing', at: ago(6) },
    { action: 'submit_verification', to: 'VERIFICATION', by: u.rahul, role: 'DEVELOPER', verb: 'marked as implemented', at: ago(5) },
    { action: 'verify', to: 'VERIFIED', by: u.sneha, role: 'QA', verb: 'verified', comment: 'Verified lockout after 5 attempts and recovery after 60s.', at: ago(4) },
    { action: 'close', to: 'CLOSED', by: u.adarsh, role: 'MANAGER', verb: 'closed', comment: 'Confirmed complete. No incidents.', at: ago(4) },
  ]);
  await makeRequest('cmrRejected', {
    type: 'CMR', title: 'Drop legacy payments_v1 collection', requester: u.neha._id, project: projects.TEAM._id, category: 'DATABASE', environment: 'PRODUCTION',
    priority: 'MEDIUM', riskLevel: 'HIGH', impactLevel: 'HIGH', affectedService: 'payments-service', description: 'Remove unused collection to free storage.',
    justification: 'Saves ~40GB storage.', implementationPlan: 'db.payments_v1.drop()', rollbackPlan: 'Restore from snapshot.', testingPlan: 'None required.',
  }, [
    { at: ago(12) },
    { action: 'reject', to: 'REJECTED', by: u.adarsh, role: 'MANAGER', verb: 'rejected', comment: 'Finance still reads this collection for audits. Need an archival plan first.', at: ago(11) },
  ]);
  await makeRequest('infraRedis', {
    type: 'INFRA', title: 'Redis instance for payment reminder queue', requester: u.rahul._id, category: 'REDIS_INSTANCE', environment: 'STAGING', priority: 'HIGH',
    justification: 'Required for BullMQ job queue used by the reminder scheduler.', resourceRequirements: 'Redis 7, 1GB memory, persistence enabled, VPC-only access.',
    additionalInfo: 'Production instance will be requested after staging validation.', requestedDate: ahead(3), project: projects.TEAM._id,
  }, [
    { at: ago(4) },
    { action: 'approve', to: 'APPROVED', by: u.adarsh, role: 'MANAGER', verb: 'approved', comment: 'Approved. Keep it small for staging.', at: ago(3) },
  ]);
  await makeRequest('infraS3', {
    type: 'INFRA', title: 'S3 bucket for KYC document uploads (QA)', requester: u.neha._id, assignee: u.vikram._id, category: 'S3_BUCKET', environment: 'QA', priority: 'MEDIUM',
    justification: 'QA needs to test the new KYC upload flow end-to-end.', resourceRequirements: 'Private bucket, SSE-S3 encryption, 30-day lifecycle rule.',
    implementationNotes: 'Bucket created via Terraform module s3-private. IAM role kyc-upload-qa attached.', requestedDate: ago(2), project: projects.TEAM._id,
  }, [
    { at: ago(6) },
    { action: 'approve', to: 'APPROVED', by: u.adarsh, role: 'MANAGER', verb: 'approved', at: ago(5) },
    { action: 'start', to: 'IN_PROGRESS', by: u.vikram, role: 'DEVOPS', verb: 'started implementing', at: ago(4) },
  ]);
  await makeRequest('infraCpu', {
    type: 'INFRA', title: 'Increase CPU/RAM for reporting server', requester: u.rahul._id, category: 'CPU_RAM_INCREASE', environment: 'PRODUCTION', priority: 'MEDIUM',
    justification: 'Month-end reports time out.', resourceRequirements: 'From 2 vCPU / 4GB to 4 vCPU / 16GB.',
  }, [
    { at: ago(2) },
    { action: 'request_changes', to: 'CHANGES_REQUESTED', by: u.adarsh, role: 'MANAGER', verb: 'requested changes on', comment: 'Please attach CPU utilisation graphs for the last 30 days.', at: ago(1) },
  ]);
  await makeRequest('infraFirewall', {
    type: 'INFRA', title: 'Open port 5432 from analytics VPC to reporting DB', requester: u.neha._id, category: 'FIREWALL_CONFIGURATION', environment: 'STAGING', priority: 'LOW',
    justification: 'Analytics team needs read replica access.', resourceRequirements: 'Inbound TCP 5432 from 10.20.0.0/16.',
  }, [{ at: ago(0, 3) }]);
  await makeRequest('mcrTimeout', {
    type: 'MCR', title: 'Increase payment gateway API timeout to 30s', requester: u.rahul._id, category: 'API_TIMEOUT', environment: 'PRODUCTION', priority: 'HIGH',
    affectedService: 'payments-service', reason: 'Gateway latency spikes during peak hours causing false failures.', currentValue: 'PG_TIMEOUT_MS=15000', proposedValue: 'PG_TIMEOUT_MS=30000',
  }, [{ at: ago(0, 8) }]);
  await makeRequest('mcrCron', {
    type: 'MCR', title: 'Move reminder cron from 09:00 to 10:30 IST', requester: u.neha._id, assignee: u.vikram._id, category: 'CRON_SCHEDULE', environment: 'PRODUCTION', priority: 'LOW',
    affectedService: 'notification-service', reason: 'Customer feedback – reminders arrive too early.', currentValue: '0 9 * * *', proposedValue: '30 10 * * *',
    implementationNotes: 'Updated CRON_REMINDER in config map and restarted pods.', verificationNotes: 'Observed run at 10:30 IST.',
  }, [
    { at: ago(10) },
    { action: 'approve', to: 'APPROVED', by: u.adarsh, role: 'MANAGER', verb: 'approved', at: ago(9) },
    { action: 'start', to: 'IN_PROGRESS', by: u.vikram, role: 'DEVOPS', verb: 'started implementing', at: ago(8) },
    { action: 'submit_verification', to: 'VERIFICATION', by: u.vikram, role: 'DEVOPS', verb: 'marked as implemented', at: ago(8) },
    { action: 'verify', to: 'VERIFIED', by: u.neha, role: 'DEVELOPER', verb: 'verified', at: ago(7) },
    { action: 'close', to: 'CLOSED', by: u.neha, role: 'DEVELOPER', verb: 'closed', at: ago(7) },
  ]);
  await makeRequest('mcrFlag', {
    type: 'MCR', title: 'Enable new_dashboard feature flag in staging', requester: u.neha._id, category: 'FEATURE_FLAG', environment: 'STAGING', priority: 'MEDIUM',
    affectedService: 'web-app', reason: 'QA to start testing the new dashboard.', currentValue: 'new_dashboard=false', proposedValue: 'new_dashboard=true',
  }, [
    { at: ago(1) },
    { action: 'approve', to: 'APPROVED', by: u.adarsh, role: 'MANAGER', verb: 'approved', at: ago(0, 20) },
  ]);
  await Issue.updateOne({ _id: byKey['TEAM-108']._id }, { linkedRequest: reqs.cmrPayment._id });
  await Issue.updateOne({ _id: byKey['TEAM-113']._id }, { linkedRequest: reqs.cmrLogin._id });
  await Issue.updateOne({ _id: byKey['INFRA-104']._id }, { linkedRequest: reqs.cmrMongo._id });

  await Comment.create({ workspace: W, entityType: 'REQUEST', entityId: reqs.cmrPayment._id, author: u.sneha._id, body: 'Will verify SMS templates on staging this afternoon.', createdAt: ago(0, 3) });
  await Comment.create({ workspace: W, entityType: 'REQUEST', entityId: reqs.infraCpu._id, author: u.rahul._id, body: 'Graphs coming shortly – collecting from Grafana.', createdAt: ago(0, 20) });

  // ---------- Deployments ----------
  const deps = [
    { key: 'DEP-1', request: reqs.cmrLogin, environment: 'STAGING', version: 'auth-service v1.8.0', status: 'SUCCESS', by: u.rahul, at: ago(6) },
    { key: 'DEP-2', request: reqs.cmrLogin, environment: 'PRODUCTION', version: 'auth-service v1.8.0', status: 'SUCCESS', by: u.vikram, at: ago(5), notes: 'Deployed 02:00 IST. Error rate normal.' },
    { key: 'DEP-3', request: reqs.cmrPayment, environment: 'STAGING', version: 'notification-service v2.4.0', status: 'SUCCESS', by: u.rahul, at: ago(1) },
    { key: 'DEP-4', request: reqs.cmrPayment, environment: 'PRODUCTION', version: 'notification-service v2.4.0', status: 'IN_PROGRESS', by: u.vikram, at: ago(0, 4), notes: 'Ramping feature flag – 10% users.' },
    { key: 'DEP-5', request: null, environment: 'QA', version: 'web-app v3.1.0-rc1', status: 'FAILED', rollback: 'ROLLED_BACK', by: u.neha, at: ago(3), notes: 'Build broke login page; rolled back to v3.0.9.' },
  ];
  for (const d of deps) {
    const dep = await Deployment.create({
      workspace: W, key: d.key, request: d.request?._id, project: d.request?.project || projects.TEAM._id, service: d.version.split(' ')[0],
      environment: d.environment, version: d.version.split(' ')[1], status: d.status, rollbackStatus: d.rollback || 'NOT_REQUIRED',
      notes: d.notes || '', deployedAt: d.at, deployedBy: d.by._id, createdAt: d.at,
      history: [{ status: d.status, rollbackStatus: d.rollback || 'NOT_REQUIRED', by: d.by._id, note: 'Deployment record created', at: d.at }],
    });
    log(d.by, 'DEPLOYMENT', dep, 'CREATED', `${d.by.name} recorded deployment ${dep.key} (${dep.version} → ${dep.environment})`, d.at);
  }
  await Counter.insertMany([
    { _id: `${W}:CMR`, seq: seqs.CMR },
    { _id: `${W}:INFRA`, seq: seqs.INFRA },
    { _id: `${W}:MCR`, seq: seqs.MCR },
    { _id: `${W}:DEP`, seq: deps.length },
  ]);

  // ---------- Notifications ----------
  const notes = [
    [u.adarsh, 'CMR_SUBMITTED', `New CMR ${reqs.cmrMongo.key} awaiting approval`, `Vikram Singh: ${reqs.cmrMongo.title}`, `/requests/${reqs.cmrMongo._id}`, u.vikram, 0.25],
    [u.adarsh, 'MCR_SUBMITTED', `New MCR ${reqs.mcrTimeout.key} awaiting approval`, `Rahul Verma: ${reqs.mcrTimeout.title}`, `/requests/${reqs.mcrTimeout._id}`, u.rahul, 0.3],
    [u.adarsh, 'INFRA_SUBMITTED', `New INFRA ${reqs.infraFirewall.key} awaiting approval`, `Neha Gupta: ${reqs.infraFirewall.title}`, `/requests/${reqs.infraFirewall._id}`, u.neha, 0.1],
    [u.rahul, 'CMR_APPROVED', `${reqs.cmrPayment.key} approved by Adarsh Chaurasiya`, 'Looks good. Ramp carefully and monitor SMS gateway errors.', `/requests/${reqs.cmrPayment._id}`, u.adarsh, 2.8],
    [u.rahul, 'INFRA_CHANGES_REQUESTED', `${reqs.infraCpu.key} requested changes by Adarsh Chaurasiya`, 'Please attach CPU utilisation graphs for the last 30 days.', `/requests/${reqs.infraCpu._id}`, u.adarsh, 1],
    [u.rahul, 'TASK_ASSIGNED', 'Sneha Iyer assigned you TEAM-110', 'Dashboard shows stale EMI amount after payment', '/issues/TEAM-110', u.sneha, 5],
    [u.rahul, 'MENTION', 'Adarsh Chaurasiya mentioned you on TEAM-108', 'let us keep the schedule configurable…', '/issues/TEAM-108', u.adarsh, 2],
    [u.rahul, 'OVERDUE', 'TEAM-110 is overdue', 'Dashboard shows stale EMI amount after payment', '/issues/TEAM-110', null, 0.5],
    [u.sneha, 'CMR_VERIFICATION', `${reqs.cmrPayment.key} marked as implemented by Rahul Verma`, 'Ready for QA verification', `/requests/${reqs.cmrPayment._id}`, u.rahul, 0.2],
    [u.vikram, 'INFRA_APPROVED', `${reqs.infraRedis.key} approved by Adarsh Chaurasiya`, reqs.infraRedis.title, `/requests/${reqs.infraRedis._id}`, u.adarsh, 3],
    [u.neha, 'SPRINT_STARTED', 'Sprint "Sprint 2" started', '8 tickets', '/sprints', u.adarsh, 7],
  ];
  await Notification.insertMany(
    notes.map(([user, type, title, message, link, actor, d]) => ({ user: user._id, workspace: W, type, title, message, link, actor: actor?._id, createdAt: ago(d), read: d > 4 }))
  );

  await ActivityLog.insertMany(logs);
  await Invitation.create({ workspace: W, email: 'new.hire@teamflow.dev', role: 'DEVELOPER', invitedBy: u.priya._id });

  console.log(`[seed] Demo data ready. Log in with any of these (password: ${DEMO_PASSWORD}):`);
  for (const p of people) console.log(`        ${p.role.padEnd(9)} ${p.email}`);
}
