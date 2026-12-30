import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Pencil, Archive, ArchiveRestore, Columns3, ListTodo, Plus, Timer, CalendarDays, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { useFetch, useSocketEvent } from '../lib/hooks';
import { useIsManager } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { Button, Spinner, Avatar, ProgressBar, Badge, StatCard, EmptyState, ConfirmModal } from '../components/ui';
import { PriorityBadge, TypeBadge } from '../components/badges';
import ActivityTimeline from '../components/ActivityTimeline';
import IssueFormModal from '../components/IssueFormModal';
import { ProjectFormModal } from './Projects';
import { PROJECT_STATUSES, STATUSES, STATUS_ORDER } from '../lib/constants';
import { fmtDate } from '../lib/utils';

const STATUS_HEX = { TODO: '#94a3b8', IN_PROGRESS: '#3b82f6', CODE_REVIEW: '#8b5cf6', TESTING: '#f59e0b', DONE: '#10b981' };

export default function ProjectDetail() {
  const { id } = useParams();
  const isManager = useIsManager();
  const { data, loading, error, reload } = useFetch(`/projects/${id}`);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [archiving, setArchiving] = useState(false);
  useSocketEvent(['issue:changed', 'project:changed', 'sprint:changed'], () => reload(true));

  if (loading) return <Spinner />;
  if (error) return <EmptyState title="Project not found" description={error} />;
  const { project, stats, activeSprint, activity } = data;

  const toggleArchive = async () => {
    try {
      await api.patch(`/projects/${project._id}`, { archived: !project.archived });
      toast.success(project.archived ? 'Project restored' : 'Project archived');
      setArchiving(false);
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const statusRows = STATUS_ORDER.map((s) => ({ key: s, name: STATUSES[s].label, value: stats.byStatus.find((x) => x._id === s)?.count || 0 }));

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-white" style={{ background: project.color }}>{project.key.slice(0, 2)}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-900">{project.name}</h1>
            <span className="font-mono text-sm text-slate-500">{project.key}</span>
            <Badge className={PROJECT_STATUSES[project.status]?.color}>{PROJECT_STATUSES[project.status]?.label}</Badge>
            <PriorityBadge priority={project.priority} />
            {project.archived && <Badge className="bg-slate-200 text-slate-700">Archived</Badge>}
          </div>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">{project.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/board?project=${project._id}`}><Button variant="secondary" icon={Columns3}>Board</Button></Link>
          <Link to={`/issues?project=${project._id}`}><Button variant="secondary" icon={ListTodo}>Tickets</Button></Link>
          {!project.archived && <Button icon={Plus} onClick={() => setCreating(true)}>Ticket</Button>}
          {isManager && (
            <>
              <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
              <Button variant="ghost" icon={project.archived ? ArchiveRestore : Archive} onClick={() => setArchiving(true)}>{project.archived ? 'Restore' : 'Archive'}</Button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total tickets" value={stats.total} icon={ListTodo} />
        <StatCard label="Completed" value={stats.done} icon={CheckCircle2} tone="green" />
        <StatCard label="Overdue" value={stats.overdue} icon={AlertTriangle} tone="red" />
        <div className="card p-4">
          <div className="flex items-baseline justify-between">
            <p className="text-2xl font-semibold">{stats.progress}%</p>
            <p className="text-xs text-slate-500">Progress</p>
          </div>
          <ProgressBar value={stats.progress} className="mt-2" color="bg-emerald-500" />
          <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
            <CalendarDays className="h-3 w-3" /> {fmtDate(project.startDate)} → {fmtDate(project.deadline)}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2">
          <h3 className="mb-3 text-sm font-semibold text-slate-700">Tickets by status</h3>
          <div className="h-52">
            <ResponsiveContainer>
              <BarChart data={statusRows}>
                <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} fontSize={12} tickLine={false} axisLine={false} width={24} />
                <Tooltip cursor={{ fill: '#f8fafc' }} />
                <Bar dataKey="value" name="Tickets" radius={[4, 4, 0, 0]}>
                  {statusRows.map((r) => <Cell key={r.key} fill={STATUS_HEX[r.key]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {stats.byType.map((t) => (
              <span key={t._id} className="flex items-center gap-1 text-xs text-slate-600"><TypeBadge type={t._id} /> {t.count}</span>
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <div className="card p-4">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-slate-700"><Timer className="h-4 w-4" /> Active sprint</h3>
            {activeSprint ? (
              <div>
                <p className="font-medium">{activeSprint.name}</p>
                <p className="text-xs text-slate-500">{activeSprint.goal}</p>
                <p className="mt-1 text-xs text-slate-500">{fmtDate(activeSprint.startDate)} → {fmtDate(activeSprint.endDate)}</p>
                <Link to={`/board?project=${project._id}&sprint=${activeSprint._id}`} className="mt-2 inline-block text-xs font-medium text-brand-600 hover:underline">Open sprint board →</Link>
              </div>
            ) : (
              <p className="text-sm text-slate-400">No active sprint. <Link to={`/sprints?project=${project._id}`} className="text-brand-600 hover:underline">Plan one</Link></p>
            )}
          </div>
          <div className="card p-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-700">Team ({project.members.length})</h3>
            <ul className="space-y-2">
              {project.members.map((m) => {
                const load = stats.byAssignee.find((a) => a._id === m._id)?.count || 0;
                return (
                  <li key={m._id} className="flex items-center gap-2 text-sm">
                    <Avatar user={m} size="sm" />
                    <span className="flex-1 truncate">{m.name}</span>
                    {project.lead?._id === m._id && <Badge className="bg-brand-50 text-brand-700">Lead</Badge>}
                    <span className="text-xs text-slate-500">{load} open</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>

      <div className="card mt-4 p-4">
        <h3 className="mb-4 text-sm font-semibold text-slate-700">Recent activity</h3>
        <ActivityTimeline items={activity} showEntity />
      </div>

      <ProjectFormModal open={editing} onClose={() => setEditing(false)} project={project} onSaved={() => reload(true)} />
      <IssueFormModal open={creating} onClose={() => setCreating(false)} defaults={{ project: project._id }} onSaved={() => reload(true)} />
      <ConfirmModal open={archiving} onClose={() => setArchiving(false)} onConfirm={toggleArchive} variant={project.archived ? 'primary' : 'danger'}
        title={project.archived ? 'Restore project?' : 'Archive project?'} confirmLabel={project.archived ? 'Restore' : 'Archive'}
        message={project.archived ? 'The project will be visible again in the active list.' : 'Archived projects are hidden from lists and no new tickets can be created. You can restore it anytime.'} />
    </div>
  );
}
