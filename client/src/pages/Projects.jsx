import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Plus, FolderKanban, Archive, Search, CalendarDays, AlertTriangle } from 'lucide-react';
import { useFetch, useSocketEvent, useDebounce, useMembers } from '../lib/hooks';
import { useIsManager } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { PageHeader, Button, Spinner, EmptyState, Modal, Field, Select, Avatar, ProgressBar, Badge, Tabs } from '../components/ui';
import { PriorityBadge } from '../components/badges';
import { PROJECT_STATUSES, PRIORITIES } from '../lib/constants';
import { fmtDate, toInputDate } from '../lib/utils';

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#0f172a'];

export function ProjectFormModal({ open, onClose, project, onSaved }) {
  const members = useMembers();
  const blank = { name: '', key: '', description: '', lead: '', members: [], startDate: '', deadline: '', status: 'ACTIVE', priority: 'MEDIUM', color: COLORS[0] };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setForm(
      project
        ? {
            name: project.name,
            key: project.key,
            description: project.description || '',
            lead: project.lead?._id || '',
            members: (project.members || []).map((m) => m._id || m),
            startDate: toInputDate(project.startDate),
            deadline: toInputDate(project.deadline),
            status: project.status,
            priority: project.priority,
            color: project.color,
          }
        : blank
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const toggleMember = (id) => setForm((f) => ({ ...f, members: f.members.includes(id) ? f.members.filter((m) => m !== id) : [...f.members, id] }));

  const submit = async () => {
    setSaving(true);
    try {
      const payload = { ...form, lead: form.lead || null };
      const { data } = project ? await api.patch(`/projects/${project._id}`, payload) : await api.post('/projects', payload);
      toast.success(project ? 'Project updated' : 'Project created');
      onSaved?.(data.project);
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={project ? 'Edit project' : 'Create project'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>{project ? 'Save' : 'Create project'}</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Project name" required className="col-span-2 sm:col-span-1">
          <input className="input" value={form.name} onChange={(e) => {
            const name = e.target.value;
            setForm((f) => ({ ...f, name, key: project || f.keyTouched ? f.key : name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() }));
          }} />
        </Field>
        <Field label="Project key" required hint="Used in ticket IDs, e.g. TEAM-101" className="col-span-2 sm:col-span-1">
          <input className="input font-mono uppercase" value={form.key} disabled={!!project} onChange={(e) => setForm({ ...form, key: e.target.value.toUpperCase(), keyTouched: true })} maxLength={10} />
        </Field>
        <Field label="Description" className="col-span-2">
          <textarea className="input" rows={3} value={form.description} onChange={set('description')} />
        </Field>
        <Field label="Start date"><input type="date" className="input" value={form.startDate} onChange={set('startDate')} /></Field>
        <Field label="Deadline"><input type="date" className="input" value={form.deadline} onChange={set('deadline')} /></Field>
        <Field label="Status"><Select value={form.status} onChange={set('status')} options={PROJECT_STATUSES} /></Field>
        <Field label="Priority"><Select value={form.priority} onChange={set('priority')} options={PRIORITIES} /></Field>
        <Field label="Project lead"><Select value={form.lead} onChange={set('lead')} placeholder="Me" options={members.map((m) => ({ value: m._id, label: m.name }))} /></Field>
        <Field label="Color">
          <div className="flex gap-1.5 pt-1">
            {COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setForm({ ...form, color: c })} className={`h-7 w-7 rounded-full ring-offset-2 ${form.color === c ? 'ring-2 ring-slate-400' : ''}`} style={{ background: c }} />
            ))}
          </div>
        </Field>
        <Field label="Members" className="col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {members.map((m) => (
              <button key={m._id} type="button" onClick={() => toggleMember(m._id)}
                className={`flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs ${form.members.includes(m._id) ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600'}`}>
                <Avatar user={m} size="xs" /> {m.name}
              </button>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}

export default function Projects() {
  const isManager = useIsManager();
  const [tab, setTab] = useState('active');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const debounced = useDebounce(search);
  const { data, loading, reload } = useFetch('/projects', { archived: tab === 'archived', search: debounced, status });
  const [creating, setCreating] = useState(false);
  useSocketEvent(['project:changed', 'issue:changed'], () => reload(true));

  return (
    <div>
      <PageHeader title="Projects" subtitle="Plan, track and deliver engineering projects."
        actions={isManager && <Button icon={Plus} onClick={() => setCreating(true)}>New project</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={PROJECT_STATUSES} />
      </div>
      {loading ? (
        <Spinner />
      ) : !data?.projects.length ? (
        <div className="card">
          <EmptyState icon={tab === 'archived' ? Archive : FolderKanban} title={tab === 'archived' ? 'No archived projects' : 'No projects yet'}
            description={isManager ? 'Create your first project to start tracking work.' : 'Ask a manager to create a project.'}
            action={isManager && tab === 'active' && <Button icon={Plus} onClick={() => setCreating(true)}>New project</Button>} />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.projects.map((p) => (
            <Link key={p._id} to={`/projects/${p._id}`} className="card group flex flex-col p-4 transition hover:border-brand-300 hover:shadow-sm">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white" style={{ background: p.color }}>{p.key.slice(0, 2)}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900 group-hover:text-brand-700">{p.name}</p>
                  <p className="font-mono text-xs text-slate-500">{p.key}</p>
                </div>
                <Badge className={PROJECT_STATUSES[p.status]?.color}>{PROJECT_STATUSES[p.status]?.label}</Badge>
              </div>
              <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-sm text-slate-500">{p.description || 'No description'}</p>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-xs text-slate-500">
                  <span>{p.stats.done}/{p.stats.total} tickets done</span>
                  <span className="font-medium text-slate-700">{p.stats.progress}%</span>
                </div>
                <ProgressBar value={p.stats.progress} />
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <div className="flex -space-x-1.5">
                  {p.members.slice(0, 5).map((m) => <Avatar key={m._id} user={m} size="sm" className="ring-2 ring-surface" />)}
                  {p.members.length > 5 && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-[10px] ring-2 ring-surface">+{p.members.length - 5}</span>}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  {p.stats.overdue > 0 && <span className="flex items-center gap-0.5 text-red-600"><AlertTriangle className="h-3.5 w-3.5" />{p.stats.overdue}</span>}
                  <PriorityBadge priority={p.priority} compact />
                  {p.deadline && <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{fmtDate(p.deadline, 'dd MMM')}</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      <ProjectFormModal open={creating} onClose={() => setCreating(false)} onSaved={() => reload(true)} />
    </div>
  );
}
