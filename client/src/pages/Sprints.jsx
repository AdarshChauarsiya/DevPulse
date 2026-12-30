import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Plus, Play, CheckCircle2, Pencil, Trash2, Timer, X, CalendarDays, Target } from 'lucide-react';
import { useFetch, useSocketEvent } from '../lib/hooks';
import { useIsManager } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { PageHeader, Button, Spinner, Select, Avatar, EmptyState, Modal, Field, ProgressBar, Badge } from '../components/ui';
import { StatusBadge, PriorityBadge, TypeDot } from '../components/badges';
import IssueFormModal from '../components/IssueFormModal';
import { cn, fmtDate, toInputDate } from '../lib/utils';

const SPRINT_COLORS = { ACTIVE: 'bg-emerald-100 text-emerald-700', PLANNED: 'bg-slate-100 text-slate-700', COMPLETED: 'bg-blue-100 text-blue-700' };

function SprintFormModal({ open, onClose, projectId, sprint, onSaved }) {
  const [form, setForm] = useState({ name: '', goal: '', startDate: '', endDate: '' });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(sprint ? { name: sprint.name, goal: sprint.goal || '', startDate: toInputDate(sprint.startDate), endDate: toInputDate(sprint.endDate) } : { name: '', goal: '', startDate: '', endDate: '' });
  }, [open, sprint]);
  const submit = async () => {
    setSaving(true);
    try {
      if (sprint) await api.patch(`/sprints/${sprint._id}`, form);
      else await api.post('/sprints', { ...form, project: projectId });
      toast.success(sprint ? 'Sprint updated' : 'Sprint created');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={sprint ? 'Edit sprint' : 'Create sprint'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>{sprint ? 'Save' : 'Create'}</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Sprint name" required className="col-span-2"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sprint 4" /></Field>
        <Field label="Sprint goal" className="col-span-2"><textarea className="input" rows={2} value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} /></Field>
        <Field label="Start date"><input type="date" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Field>
        <Field label="End date"><input type="date" className="input" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function CompleteModal({ open, onClose, sprint, planned, onDone }) {
  const [moveTo, setMoveTo] = useState('backlog');
  const [saving, setSaving] = useState(false);
  if (!sprint) return null;
  const open_ = sprint.stats.totalIssues - sprint.stats.completedIssues;
  const submit = async () => {
    setSaving(true);
    try {
      await api.post(`/sprints/${sprint._id}/complete`, { moveTo });
      toast.success(`${sprint.name} completed`);
      onDone();
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={`Complete ${sprint.name}`} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="success" onClick={submit} loading={saving}>Complete sprint</Button></>}>
      <div className="space-y-3 text-sm">
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xl font-semibold text-emerald-700">{sprint.stats.completedIssues}</p><p className="text-xs text-emerald-700">completed tickets</p></div>
          <div className="rounded-lg bg-amber-50 p-3"><p className="text-xl font-semibold text-amber-700">{open_}</p><p className="text-xs text-amber-700">open tickets</p></div>
        </div>
        <p className="text-slate-600">Story points: <b>{sprint.stats.completedPoints}</b> of <b>{sprint.stats.totalPoints}</b> completed.</p>
        {open_ > 0 && (
          <Field label="Move open tickets to">
            <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} options={[{ value: 'backlog', label: 'Backlog' }, ...planned.map((p) => ({ value: p._id, label: p.name }))]} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

function IssueRow({ issue, action }) {
  return (
    <li className="group flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50">
      <TypeDot type={issue.type} />
      <Link to={`/issues/${issue.key}`} className="w-20 shrink-0 font-mono text-xs text-brand-700 hover:underline">{issue.key}</Link>
      <span className="min-w-0 flex-1 truncate">{issue.title}</span>
      <PriorityBadge priority={issue.priority} compact />
      <span className="w-8 text-center text-xs text-slate-500">{issue.storyPoints ?? '–'}</span>
      <Avatar user={issue.assignee} size="sm" />
      <StatusBadge status={issue.status} />
      {action}
    </li>
  );
}

function SprintPanel({ sprint, isManager, planned, onChanged, backlog }) {
  const [expanded, setExpanded] = useState(sprint.status !== 'COMPLETED');
  const { data, reload } = useFetch('/issues', { sprint: sprint._id, limit: 200, sort: 'board' }, { enabled: expanded });
  const [editing, setEditing] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState([]);
  useSocketEvent('issue:changed', () => expanded && reload(true));
  const s = sprint.stats;
  const pct = s.totalPoints ? Math.round((s.completedPoints / s.totalPoints) * 100) : s.totalIssues ? Math.round((s.completedIssues / s.totalIssues) * 100) : 0;

  const act = async (fn, msg) => {
    try {
      await fn();
      if (msg) toast.success(msg);
      onChanged();
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button onClick={() => setExpanded((e) => !e)} className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-slate-900">{sprint.name}</h3>
            <Badge className={SPRINT_COLORS[sprint.status]}>{sprint.status}</Badge>
            <span className="text-xs text-slate-500">{s.totalIssues} tickets</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{fmtDate(sprint.startDate, 'dd MMM')} → {fmtDate(sprint.endDate, 'dd MMM yyyy')}</span>
            {sprint.goal && <span className="flex items-center gap-1"><Target className="h-3.5 w-3.5" />{sprint.goal}</span>}
          </div>
        </button>
        <div className="w-48">
          <div className="mb-1 flex justify-between text-xs text-slate-500"><span>{s.completedPoints}/{s.totalPoints} pts</span><span>{pct}%</span></div>
          <ProgressBar value={pct} color={sprint.status === 'COMPLETED' ? 'bg-blue-500' : 'bg-emerald-500'} />
        </div>
        {isManager && sprint.status !== 'COMPLETED' && (
          <div className="flex gap-1">
            {sprint.status === 'PLANNED' && <Button size="sm" variant="success" icon={Play} onClick={() => act(() => api.post(`/sprints/${sprint._id}/start`), `${sprint.name} started`)}>Start</Button>}
            {sprint.status === 'ACTIVE' && <Button size="sm" variant="success" icon={CheckCircle2} onClick={() => setCompleting(true)}>Complete</Button>}
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(true)} />
            {sprint.status === 'PLANNED' && <Button size="sm" variant="ghost" icon={Trash2} className="text-red-600" onClick={() => confirm(`Delete ${sprint.name}? Tickets go back to the backlog.`) && act(() => api.delete(`/sprints/${sprint._id}`), 'Sprint deleted')} />}
          </div>
        )}
      </div>
      {sprint.status === 'COMPLETED' && sprint.summary && (
        <div className="mx-4 mb-3 grid grid-cols-4 gap-2 rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500">
          <div><p className="text-base font-semibold text-slate-800">{sprint.summary.completedIssues}/{sprint.summary.totalIssues}</p>tickets done</div>
          <div><p className="text-base font-semibold text-slate-800">{sprint.summary.completedPoints}/{sprint.summary.totalPoints}</p>story points</div>
          <div><p className="text-base font-semibold text-slate-800">{sprint.summary.carriedOver}</p>carried over</div>
          <div><p className="text-base font-semibold text-slate-800">{fmtDate(sprint.completedAt, 'dd MMM')}</p>completed</div>
        </div>
      )}
      {expanded && (
        <div className="border-t border-slate-100">
          <ul className="divide-y divide-slate-50">
            {(data?.items || []).map((i) => (
              <IssueRow key={i._id} issue={i} action={sprint.status !== 'COMPLETED' && (
                <button title="Remove from sprint" onClick={() => act(() => api.delete(`/sprints/${sprint._id}/issues/${i._id}`))} className="invisible rounded p-1 text-slate-400 hover:text-red-600 group-hover:visible"><X className="h-3.5 w-3.5" /></button>
              )} />
            ))}
            {data?.items.length === 0 && <li className="px-4 py-4 text-center text-sm text-slate-400">No tickets in this sprint yet.</li>}
          </ul>
          {sprint.status !== 'COMPLETED' && (
            <div className="border-t border-slate-100 p-2">
              <Button size="sm" variant="ghost" icon={Plus} onClick={() => { setSelected([]); setAdding(true); }}>Add tickets from backlog</Button>
            </div>
          )}
        </div>
      )}
      <SprintFormModal open={editing} onClose={() => setEditing(false)} sprint={sprint} onSaved={onChanged} />
      <CompleteModal open={completing} onClose={() => setCompleting(false)} sprint={sprint} planned={planned} onDone={onChanged} />
      <Modal open={adding} onClose={() => setAdding(false)} title={`Add tickets to ${sprint.name}`} size="lg"
        footer={<><Button variant="secondary" onClick={() => setAdding(false)}>Cancel</Button><Button disabled={!selected.length} onClick={() => act(() => api.post(`/sprints/${sprint._id}/issues`, { issueIds: selected }), `${selected.length} ticket(s) added`).then(() => setAdding(false))}>Add {selected.length || ''}</Button></>}>
        {backlog.length === 0 ? <p className="text-sm text-slate-500">The backlog is empty.</p> : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {backlog.map((i) => (
              <li key={i._id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <input type="checkbox" checked={selected.includes(i._id)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, i._id] : s.filter((x) => x !== i._id)))} />
                <TypeDot type={i.type} /><span className="font-mono text-xs text-slate-500">{i.key}</span>
                <span className="flex-1 truncate">{i.title}</span>
                <span className="text-xs text-slate-500">{i.storyPoints ?? '–'} pts</span>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}

export default function Sprints() {
  const [params, setParams] = useSearchParams();
  const isManager = useIsManager();
  const { data: projData } = useFetch('/projects');
  const projects = projData?.projects || [];
  const projectId = params.get('project') || projects[0]?._id || '';
  const { data, loading, reload } = useFetch('/sprints', { project: projectId }, { enabled: !!projectId });
  const { data: backlogData, reload: reloadBacklog } = useFetch('/issues', { project: projectId, backlog: 'true', limit: 200, excludeDone: 'true' }, { enabled: !!projectId });
  const [creating, setCreating] = useState(false);
  const [creatingIssue, setCreatingIssue] = useState(false);
  useSocketEvent(['sprint:changed', 'issue:changed'], () => { reload(true); reloadBacklog(true); });

  const refresh = () => { reload(true); reloadBacklog(true); };
  if (projData && !projects.length) return <EmptyState icon={Timer} title="No projects" description="Create a project to plan sprints." />;
  const sprints = data?.sprints || [];
  const planned = sprints.filter((s) => s.status === 'PLANNED');
  const backlog = (backlogData?.items || []).filter((i) => i.type !== 'EPIC');

  return (
    <div>
      <PageHeader title="Sprints" subtitle="Plan sprints, track progress and review completed work."
        actions={<>
          <Select className="w-56" value={projectId} onChange={(e) => setParams({ project: e.target.value })} options={projects.map((p) => ({ value: p._id, label: `${p.key} – ${p.name}` }))} />
          {isManager && <Button icon={Plus} onClick={() => setCreating(true)}>New sprint</Button>}
        </>} />
      {loading && !data ? <Spinner /> : (
        <div className="space-y-4">
          {sprints.length === 0 && <div className="card"><EmptyState icon={Timer} title="No sprints yet" description={isManager ? 'Create a sprint and add tickets from the backlog.' : 'A manager can create sprints for this project.'} /></div>}
          {sprints.map((s) => <SprintPanel key={s._id} sprint={s} isManager={isManager} planned={planned.filter((p) => p._id !== s._id)} onChanged={refresh} backlog={backlog} />)}
          <div className="card">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <div>
                <h3 className="font-semibold text-slate-900">Backlog</h3>
                <p className="text-xs text-slate-500">{backlog.length} open tickets · {backlog.reduce((s, i) => s + (i.storyPoints || 0), 0)} pts</p>
              </div>
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setCreatingIssue(true)}>Create ticket</Button>
            </div>
            <ul className={cn('divide-y divide-slate-50', !backlog.length && 'p-4')}>
              {backlog.length === 0 ? <p className="text-center text-sm text-slate-400">Backlog is empty.</p> : backlog.map((i) => <IssueRow key={i._id} issue={i} />)}
            </ul>
          </div>
        </div>
      )}
      <SprintFormModal open={creating} onClose={() => setCreating(false)} projectId={projectId} onSaved={refresh} />
      <IssueFormModal open={creatingIssue} onClose={() => setCreatingIssue(false)} defaults={{ project: projectId }} onSaved={refresh} />
    </div>
  );
}
