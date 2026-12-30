import { Link, useNavigate } from 'react-router-dom';
import { FolderKanban, ListTodo, CheckCircle2, Clock, AlertTriangle, ShieldCheck, Timer, Activity, GitPullRequestArrow, CalendarClock } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis } from 'recharts';
import { useFetch, useSocketEvent } from '../lib/hooks';
import { useAuth, useIsManager } from '../store/authStore';
import { PageHeader, StatCard, Spinner, Avatar, ProgressBar, EmptyState } from '../components/ui';
import { StatusBadge, PriorityBadge, RequestStatusBadge, RequestTypeBadge, EnvBadge, TypeDot } from '../components/badges';
import ActivityTimeline from '../components/ActivityTimeline';
import { STATUSES, STATUS_ORDER } from '../lib/constants';
import { fmtDate, timeAgo, isOverdue, cn } from '../lib/utils';

const STATUS_HEX = { TODO: '#94a3b8', IN_PROGRESS: '#3b82f6', CODE_REVIEW: '#8b5cf6', TESTING: '#f59e0b', DONE: '#10b981' };

function SprintCards({ sprints }) {
  if (!sprints?.length) return <EmptyState icon={Timer} title="No active sprints" description="Start a sprint from the Sprints page." />;
  return (
    <div className="space-y-3">
      {sprints.map((s) => {
        const pct = s.stats.points ? Math.round((s.stats.donePoints / s.stats.points) * 100) : s.stats.total ? Math.round((s.stats.done / s.stats.total) * 100) : 0;
        return (
          <div key={s._id}>
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="font-medium text-slate-700">
                <span className="mr-1.5 font-mono text-xs text-slate-400">{s.project?.key}</span>
                {s.name}
              </span>
              <span className="text-xs text-slate-500">
                {s.stats.donePoints}/{s.stats.points} pts · ends {fmtDate(s.endDate, 'dd MMM')}
              </span>
            </div>
            <ProgressBar value={pct} />
          </div>
        );
      })}
    </div>
  );
}

function StatusDonut({ data }) {
  const rows = STATUS_ORDER.map((s) => ({ name: STATUSES[s].label, key: s, value: data?.[s] || 0 })).filter((r) => r.value);
  if (!rows.length) return <EmptyState title="No tickets yet" />;
  return (
    <div className="flex items-center gap-4">
      <div className="h-40 w-40">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={rows} dataKey="value" innerRadius={45} outerRadius={70} paddingAngle={2}>
              {rows.map((r) => <Cell key={r.key} fill={STATUS_HEX[r.key]} />)}
            </Pie>
            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="space-y-1.5 text-sm">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_HEX[r.key] }} />
            <span className="text-slate-600">{r.name}</span>
            <span className="font-medium text-slate-800">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ManagerDashboard() {
  const navigate = useNavigate();
  const { data, loading, reload } = useFetch('/dashboard/manager');
  useSocketEvent(['issue:changed', 'request:changed', 'sprint:changed'], () => reload(true));
  if (loading || !data) return <Spinner />;
  const t = data.totals;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Total projects" value={t.projects} icon={FolderKanban} onClick={() => navigate('/projects')} />
        <StatCard label="Active projects" value={t.activeProjects} icon={Activity} tone="blue" />
        <StatCard label="Total tickets" value={t.tickets} icon={ListTodo} tone="slate" onClick={() => navigate('/issues')} />
        <StatCard label="Completed" value={t.completed} icon={CheckCircle2} tone="green" onClick={() => navigate('/issues?status=DONE')} />
        <StatCard label="Pending" value={t.pending} icon={Clock} tone="amber" onClick={() => navigate('/issues?excludeDone=true')} />
        <StatCard label="Overdue" value={t.overdue} icon={AlertTriangle} tone="red" onClick={() => navigate('/issues?overdue=true')} />
        <StatCard label="Pending approvals" value={t.pendingApprovals} icon={ShieldCheck} tone="brand" onClick={() => navigate('/approvals')} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Tickets by status</h3>
          <StatusDonut data={data.issuesByStatus} />
        </div>
        <div className="card p-4 lg:col-span-2">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Developer workload (open tickets)</h3>
          {data.workload.length ? (
            <div className="h-48">
              <ResponsiveContainer>
                <BarChart data={data.workload.map((w) => ({ name: w.user.name.split(' ')[0], open: w.open, done: w.done }))}>
                  <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis fontSize={12} allowDecimals={false} tickLine={false} axisLine={false} width={24} />
                  <Tooltip cursor={{ fill: '#f1f5f9' }} />
                  <Bar dataKey="open" name="Open" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="done" name="Done" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No assigned tickets" />
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700">Waiting for approval</h3>
            <Link to="/approvals" className="text-xs font-medium text-brand-600 hover:underline">Open approvals →</Link>
          </div>
          {data.pendingApprovals.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="Nothing to approve" description="All requests have been reviewed." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.pendingApprovals.map((r) => (
                <li key={r._id}>
                  <Link to={`/requests/${r._id}`} className="flex items-center gap-3 py-2.5 hover:bg-slate-50">
                    <RequestTypeBadge type={r.type} />
                    <span className="font-mono text-xs text-slate-500">{r.key}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">{r.title}</span>
                    <EnvBadge env={r.environment} />
                    <Avatar user={r.requester} size="sm" />
                    <span className="w-20 text-right text-xs text-slate-400">{timeAgo(r.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Request statistics</h3>
          <div className="space-y-3">
            {['CMR', 'INFRA', 'MCR'].map((type) => {
              const s = data.requests[type] || { total: 0, pending: 0, open: 0, closed: 0, rejected: 0 };
              return (
                <div key={type} className="rounded-lg bg-slate-50 p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <RequestTypeBadge type={type} />
                    <span className="text-sm font-semibold">{s.total}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-center text-[11px] text-slate-500">
                    <div><p className="text-sm font-semibold text-amber-600">{s.pending}</p>Pending</div>
                    <div><p className="text-sm font-semibold text-blue-600">{s.open}</p>Open</div>
                    <div><p className="text-sm font-semibold text-emerald-600">{s.closed}</p>Closed</div>
                    <div><p className="text-sm font-semibold text-red-600">{s.rejected}</p>Rejected</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Sprint progress</h3>
          <SprintCards sprints={data.sprints} />
        </div>
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-700">Recent activity</h3>
            <Link to="/activity" className="text-xs font-medium text-brand-600 hover:underline">View all →</Link>
          </div>
          <ActivityTimeline items={data.recent} showEntity />
        </div>
      </div>
    </>
  );
}

function DeveloperDashboard() {
  const navigate = useNavigate();
  const { data, loading, reload } = useFetch('/dashboard/developer');
  useSocketEvent(['issue:changed', 'request:changed'], () => reload(true));
  if (loading || !data) return <Spinner />;
  const t = data.totals;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatCard label="Assigned to me" value={t.assigned} icon={ListTodo} onClick={() => navigate('/issues?assignee=me')} />
        <StatCard label="Pending" value={t.pending} icon={Clock} tone="amber" />
        <StatCard label="In progress" value={t.inProgress} icon={Activity} tone="blue" />
        <StatCard label="Completed" value={t.completed} icon={CheckCircle2} tone="green" />
        <StatCard label="Overdue" value={t.overdue} icon={AlertTriangle} tone="red" />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-700">My open tasks</h3>
            <Link to="/issues?assignee=me&excludeDone=true" className="text-xs font-medium text-brand-600 hover:underline">View all →</Link>
          </div>
          {data.myTasks.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="No open tasks" description="Enjoy the calm 🎉" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.myTasks.map((i) => (
                <li key={i._id}>
                  <Link to={`/issues/${i.key}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                    <TypeDot type={i.type} />
                    <span className="w-20 font-mono text-xs text-slate-500">{i.key}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">{i.title}</span>
                    <PriorityBadge priority={i.priority} compact />
                    <StatusBadge status={i.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-4">
          <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
            <CalendarClock className="h-4 w-4" /> Upcoming deadlines (7 days)
          </h3>
          {data.upcoming.length === 0 ? (
            <p className="text-sm text-slate-400">No deadlines this week.</p>
          ) : (
            <ul className="space-y-2">
              {data.upcoming.map((i) => (
                <li key={i._id}>
                  <Link to={`/issues/${i.key}`} className="flex items-center gap-2 text-sm hover:text-brand-700">
                    <span className="font-mono text-xs text-slate-500">{i.key}</span>
                    <span className="min-w-0 flex-1 truncate">{i.title}</span>
                    <span className={cn('text-xs', isOverdue(i.dueDate, i.status) ? 'text-red-600' : 'text-slate-500')}>{fmtDate(i.dueDate, 'dd MMM')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
            <GitPullRequestArrow className="h-4 w-4" /> My raised requests
          </h3>
          {data.myRequests.length === 0 ? (
            <p className="text-sm text-slate-400">You haven't raised any requests.</p>
          ) : (
            <ul className="space-y-2">
              {data.myRequests.map((r) => (
                <li key={r._id}>
                  <Link to={`/requests/${r._id}`} className="flex items-center gap-2 text-sm hover:text-brand-700">
                    <span className="font-mono text-xs text-slate-500">{r.key}</span>
                    <span className="min-w-0 flex-1 truncate">{r.title}</span>
                    <RequestStatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Requests assigned to me</h3>
          {data.assignedRequests.length === 0 ? (
            <p className="text-sm text-slate-400">Nothing to implement right now.</p>
          ) : (
            <ul className="space-y-2">
              {data.assignedRequests.map((r) => (
                <li key={r._id}>
                  <Link to={`/requests/${r._id}`} className="flex items-center gap-2 text-sm hover:text-brand-700">
                    <RequestTypeBadge type={r.type} />
                    <span className="min-w-0 flex-1 truncate">{r.title}</span>
                    <RequestStatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Sprint progress</h3>
          <SprintCards sprints={data.sprints} />
        </div>
      </div>
    </>
  );
}

export default function Overview() {
  const user = useAuth((s) => s.user);
  const workspace = useAuth((s) => s.workspaces.find((w) => w._id === s.workspaceId));
  const isManager = useIsManager();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div>
      <PageHeader title={`${greet}, ${user?.name?.split(' ')[0] || ''} 👋`} subtitle={`${workspace?.name} · ${isManager ? 'Manager dashboard' : 'Your work at a glance'}`} />
      {isManager ? <ManagerDashboard /> : <DeveloperDashboard />}
    </div>
  );
}
