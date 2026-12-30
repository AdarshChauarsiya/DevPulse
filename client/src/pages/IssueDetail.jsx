import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Pencil, Trash2, Link2, Plus, X, ChevronRight, GitPullRequestArrow } from 'lucide-react';
import { useFetch, useSocketEvent, useMembers } from '../lib/hooks';
import { useAuth, useIsManager } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { Button, Spinner, Avatar, EmptyState, Select, Modal, Field, Tabs, ConfirmModal } from '../components/ui';
import { StatusBadge, PriorityBadge, TypeBadge, TypeDot, RequestStatusBadge } from '../components/badges';
import IssueFormModal from '../components/IssueFormModal';
import Comments from '../components/Comments';
import Attachments from '../components/Attachments';
import ActivityTimeline from '../components/ActivityTimeline';
import { STATUSES, PRIORITIES } from '../lib/constants';
import { fmtDate, fmtDateTime, isOverdue, cn, humanize, toInputDate } from '../lib/utils';

const LINK_TYPES = { RELATES_TO: 'relates to', BLOCKS: 'blocks', IS_BLOCKED_BY: 'is blocked by', DUPLICATES: 'duplicates' };

function LinkModal({ open, onClose, issue, onSaved }) {
  const [target, setTarget] = useState('');
  const [type, setType] = useState('RELATES_TO');
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      await api.post(`/issues/${issue._id}/links`, { issue: target.trim(), type });
      toast.success('Linked');
      setTarget('');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Link ticket" size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving} disabled={!target.trim()}>Link</Button></>}>
      <div className="space-y-3">
        <Field label="Relationship"><Select value={type} onChange={(e) => setType(e.target.value)} options={LINK_TYPES} /></Field>
        <Field label="Ticket ID" hint="e.g. TEAM-104"><input className="input font-mono uppercase" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function SideField({ label, children }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-center gap-2 py-1.5 text-sm">
      <span className="text-xs text-slate-500">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default function IssueDetail() {
  const { key } = useParams();
  const navigate = useNavigate();
  const me = useAuth((s) => s.user);
  const isManager = useIsManager();
  const members = useMembers();
  const { data, loading, error, reload } = useFetch(`/issues/${key}`);
  const { data: actData, reload: reloadActivity } = useFetch(data?.issue ? `/issues/${data.issue._id}/activity` : null, {}, { enabled: !!data?.issue });
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [addingSub, setAddingSub] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState('comments');

  useSocketEvent('issue:changed', (p) => {
    if (p.reconnect || p.key === key || p.kind === 'bulk' || p.id === data?.issue?._id) {
      if (p.kind === 'deleted' && p.key === key) return navigate('/issues');
      reload(true);
      reloadActivity(true);
    }
  });

  if (loading) return <Spinner />;
  if (error) return <EmptyState title="Ticket not found" description={error} action={<Link to="/issues"><Button variant="secondary">Back to tickets</Button></Link>} />;
  const { issue, children } = data;

  const quickUpdate = async (patch) => {
    try {
      await api.patch(`/issues/${issue._id}`, patch);
      reload(true);
      reloadActivity(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const remove = async () => {
    try {
      await api.delete(`/issues/${issue._id}`);
      toast.success(`${issue.key} deleted`);
      navigate('/issues');
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const unlink = async (targetId) => {
    try {
      await api.delete(`/issues/${issue._id}/links/${targetId}`);
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const canDelete = isManager || issue.reporter?._id === me?._id;
  const doneChildren = children.filter((c) => c.status === 'DONE').length;

  return (
    <div>
      <nav className="mb-3 flex items-center gap-1 text-xs text-slate-500">
        <Link to="/projects" className="hover:underline">Projects</Link>
        <ChevronRight className="h-3 w-3" />
        <Link to={`/projects/${issue.project._id}`} className="hover:underline">{issue.project.name}</Link>
        {issue.parent && (
          <>
            <ChevronRight className="h-3 w-3" />
            <Link to={`/issues/${issue.parent.key}`} className="hover:underline">{issue.parent.key}</Link>
          </>
        )}
        <ChevronRight className="h-3 w-3" />
        <span className="font-mono text-slate-700">{issue.key}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          <div className="card p-5">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex items-center gap-2">
                  <TypeBadge type={issue.type} />
                  <span className="font-mono text-sm text-slate-500">{issue.key}</span>
                </div>
                <h1 className="text-xl font-semibold text-slate-900">{issue.title}</h1>
              </div>
              <div className="flex gap-1">
                <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>
                {canDelete && <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDeleting(true)} className="text-red-600 hover:bg-red-50" />}
              </div>
            </div>
            <div className="mt-4">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Description</h3>
              {issue.description ? <p className="prose-text">{issue.description}</p> : <p className="text-sm italic text-slate-400">No description provided.</p>}
            </div>
          </div>

          <div className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-700">
                Child tickets {children.length > 0 && <span className="font-normal text-slate-500">({doneChildren}/{children.length} done)</span>}
              </h3>
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setAddingSub(true)}>Add child</Button>
            </div>
            {children.length === 0 ? (
              <p className="text-sm text-slate-400">No child tickets.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {children.map((c) => (
                  <li key={c._id}>
                    <Link to={`/issues/${c.key}`} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                      <TypeDot type={c.type} />
                      <span className="font-mono text-xs text-slate-500">{c.key}</span>
                      <span className={cn('flex-1 truncate', c.status === 'DONE' && 'text-slate-400 line-through')}>{c.title}</span>
                      <Avatar user={c.assignee} size="xs" />
                      <StatusBadge status={c.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700"><Link2 className="h-4 w-4" /> Linked tickets</h3>
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setLinking(true)}>Link</Button>
            </div>
            {issue.links.length === 0 ? (
              <p className="text-sm text-slate-400">No linked tickets.</p>
            ) : (
              <ul className="space-y-1.5">
                {issue.links.filter((l) => l.issue).map((l) => (
                  <li key={l._id} className="group flex items-center gap-2 text-sm">
                    <span className="w-24 text-xs text-slate-500">{LINK_TYPES[l.type]}</span>
                    <TypeDot type={l.issue.type} />
                    <Link to={`/issues/${l.issue.key}`} className="font-mono text-xs text-brand-700 hover:underline">{l.issue.key}</Link>
                    <span className="flex-1 truncate">{l.issue.title}</span>
                    <StatusBadge status={l.issue.status} />
                    <button onClick={() => unlink(l.issue._id)} className="invisible rounded p-0.5 text-slate-400 hover:text-red-600 group-hover:visible"><X className="h-3.5 w-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-5">
            <Attachments endpoint={`/issues/${issue._id}`} attachments={issue.attachments} onChange={() => reload(true)} />
          </div>

          <div className="card p-5">
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'comments', label: 'Comments' }, { value: 'history', label: 'Activity history' }]} />
            {tab === 'comments' ? <Comments entityType="ISSUE" entityId={issue._id} /> : <ActivityTimeline items={actData?.activity || []} />}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="card p-4">
            <Select value={issue.status} onChange={(e) => quickUpdate({ status: e.target.value })} options={STATUSES} className="mb-3 font-medium" />
            <SideField label="Assignee">
              <Select className="py-1.5" value={issue.assignee?._id || ''} onChange={(e) => quickUpdate({ assignee: e.target.value || null })} placeholder="Unassigned" options={members.map((m) => ({ value: m._id, label: m.name }))} />
            </SideField>
            <SideField label="Reporter">
              <div className="flex items-center gap-2"><Avatar user={issue.reporter} size="sm" />{issue.reporter?.name}</div>
            </SideField>
            <SideField label="Priority">
              <Select className="py-1.5" value={issue.priority} onChange={(e) => quickUpdate({ priority: e.target.value })} options={PRIORITIES} />
            </SideField>
            <SideField label="Due date">
              <input type="date" className={cn('input py-1.5', isOverdue(issue.dueDate, issue.status) && 'border-red-300 text-red-600')} value={toInputDate(issue.dueDate)} onChange={(e) => quickUpdate({ dueDate: e.target.value || null })} />
            </SideField>
            <SideField label="Story points">{issue.storyPoints ?? '—'}</SideField>
            <SideField label="Sprint">{issue.sprint ? <span>{issue.sprint.name} <span className="text-xs text-slate-400">({humanize(issue.sprint.status)})</span></span> : 'Backlog'}</SideField>
            <SideField label="Labels">
              <div className="flex flex-wrap gap-1">{issue.labels.length ? issue.labels.map((l) => <span key={l} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{l}</span>) : '—'}</div>
            </SideField>
            <SideField label="Project">
              <Link to={`/projects/${issue.project._id}`} className="text-brand-700 hover:underline">{issue.project.key}</Link>
            </SideField>
          </div>
          {issue.linkedRequest && (
            <div className="card p-4">
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500"><GitPullRequestArrow className="h-3.5 w-3.5" /> Linked request</h3>
              <Link to={`/requests/${issue.linkedRequest._id}`} className="block text-sm hover:text-brand-700">
                <span className="font-mono text-xs text-slate-500">{issue.linkedRequest.key}</span> {issue.linkedRequest.title}
              </Link>
              <div className="mt-1"><RequestStatusBadge status={issue.linkedRequest.status} /></div>
            </div>
          )}
          <div className="card space-y-1 p-4 text-xs text-slate-500">
            <p>Created {fmtDateTime(issue.createdAt)}</p>
            <p>Updated {fmtDateTime(issue.updatedAt)}</p>
            {issue.completedAt && <p>Completed {fmtDate(issue.completedAt)}</p>}
          </div>
        </aside>
      </div>

      <IssueFormModal open={editing} onClose={() => setEditing(false)} issue={issue} onSaved={() => { reload(true); reloadActivity(true); }} />
      <IssueFormModal open={addingSub} onClose={() => setAddingSub(false)} defaults={{ project: issue.project._id, parent: issue._id, type: 'SUBTASK', sprint: issue.sprint?._id || '' }} onSaved={() => reload(true)} />
      <LinkModal open={linking} onClose={() => setLinking(false)} issue={issue} onSaved={() => reload(true)} />
      <ConfirmModal open={deleting} onClose={() => setDeleting(false)} onConfirm={remove} title={`Delete ${issue.key}?`} confirmLabel="Delete"
        message="This permanently removes the ticket and its comments. Child tickets will be detached. This cannot be undone." />
    </div>
  );
}
