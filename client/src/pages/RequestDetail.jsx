import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Pencil, Check, X, MessageSquareWarning, ChevronRight, Rocket, Plus, ShieldCheck, Save } from 'lucide-react';
import { useFetch, useSocketEvent, useMembers } from '../lib/hooks';
import { useIsManager } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { Button, Spinner, Avatar, EmptyState, Modal, Field, Select, Tabs, Badge } from '../components/ui';
import { RequestStatusBadge, RequestTypeBadge, EnvBadge, PriorityBadge, StatusBadge, TypeDot, DeployStatusBadge } from '../components/badges';
import RequestFormModal from '../components/RequestFormModal';
import Comments from '../components/Comments';
import Attachments from '../components/Attachments';
import ActivityTimeline from '../components/ActivityTimeline';
import { DeploymentFormModal } from './Deployments';
import { CATEGORIES, REQUEST_FLOW, REQUEST_STATUSES, REQUEST_TYPES, RISK_LEVELS, ROLES } from '../lib/constants';
import { cn, fmtDate, fmtDateTime, humanize, timeAgo } from '../lib/utils';

const ACTION_STYLE = {
  approve: { variant: 'success', icon: Check },
  reject: { variant: 'danger', icon: X },
  request_changes: { variant: 'warning', icon: MessageSquareWarning },
  fail_verification: { variant: 'danger', icon: X },
  verify: { variant: 'success', icon: ShieldCheck },
  close: { variant: 'primary', icon: Check },
};
const TIMELINE_COLOR = { approve: 'bg-emerald-500', reject: 'bg-red-500', request_changes: 'bg-orange-500', fail_verification: 'bg-red-500', close: 'bg-slate-700', verify: 'bg-teal-500' };

function Stepper({ status }) {
  const offTrack = ['REJECTED', 'CHANGES_REQUESTED'].includes(status);
  const idx = REQUEST_FLOW.indexOf(status);
  return (
    <div className="flex items-center overflow-x-auto py-1">
      {REQUEST_FLOW.map((s, i) => {
        const done = !offTrack && i < idx;
        const current = s === status;
        return (
          <div key={s} className="flex items-center">
            <div className="flex flex-col items-center gap-1">
              <div className={cn('flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-semibold',
                done ? 'border-emerald-500 bg-emerald-500 text-white' : current ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-surface text-slate-400')}>
                {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </div>
              <span className={cn('whitespace-nowrap text-[11px]', current ? 'font-semibold text-brand-700' : 'text-slate-500')}>{REQUEST_STATUSES[s].label}</span>
            </div>
            {i < REQUEST_FLOW.length - 1 && <div className={cn('mx-1 mb-4 h-0.5 w-8 md:w-14', done ? 'bg-emerald-500' : 'bg-slate-200')} />}
          </div>
        );
      })}
      {offTrack && <div className="ml-4 mb-4"><RequestStatusBadge status={status} /></div>}
    </div>
  );
}

function Section({ title, children, mono }) {
  if (!children) return null;
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <p className={cn('prose-text', mono && 'font-mono text-xs')}>{children}</p>
    </div>
  );
}

function NotesEditor({ request, field, label, onSaved }) {
  const [value, setValue] = useState(request[field] || '');
  const [saving, setSaving] = useState(false);
  const dirty = value !== (request[field] || '');
  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/requests/${request._id}`, { [field]: value });
      toast.success(`${label} saved`);
      onSaved();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div>
      <label className="label">{label}</label>
      <textarea className="input" rows={3} value={value} onChange={(e) => setValue(e.target.value)} />
      {dirty && <Button size="sm" className="mt-1.5" icon={Save} onClick={save} loading={saving}>Save</Button>}
    </div>
  );
}

export default function RequestDetail() {
  const { id } = useParams();
  const members = useMembers();
  const isManager = useIsManager();
  const { data, loading, error, reload } = useFetch(`/requests/${id}`);
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(null);
  const [comment, setComment] = useState('');
  const [acting, setActing] = useState(false);
  const [tab, setTab] = useState('comments');
  const [deploying, setDeploying] = useState(false);
  useSocketEvent(['request:changed', 'deployment:changed'], (p) => (p.reconnect || p.id === id || !p.type) && reload(true));

  if (loading) return <Spinner />;
  if (error) return <EmptyState title="Request not found" description={error} />;
  const { request: r, actions, permissions, deployments, activity } = data;

  const doAction = async () => {
    if (pending.requireComment && !comment.trim()) return toast.error(pending.name === 'reject' ? 'A rejection reason is mandatory' : 'Please add a comment');
    setActing(true);
    try {
      await api.post(`/requests/${r._id}/transition`, { action: pending.name, comment });
      toast.success(`${pending.label} – done`);
      setPending(null);
      setComment('');
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setActing(false);
    }
  };

  const assign = async (field, value) => {
    try {
      await api.post(`/requests/${r._id}/assign`, { [field]: value || null });
      toast.success('Assignment updated');
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const decisions = r.timeline.filter((t) => t.isDecision);
  const assigneeLabel = r.type === 'INFRA' ? 'Infra engineer' : 'Implementation owner';
  const assigneeOptions = members.filter((m) => r.type !== 'INFRA' || ['DEVOPS', 'ADMIN'].includes(m.role));

  return (
    <div>
      <nav className="mb-3 flex items-center gap-1 text-xs text-slate-500">
        <Link to={REQUEST_TYPES[r.type].path} className="hover:underline">{REQUEST_TYPES[r.type].name}s</Link>
        <ChevronRight className="h-3 w-3" /><span className="font-mono text-slate-700">{r.key}</span>
      </nav>

      <div className="card mb-4 p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <RequestTypeBadge type={r.type} />
              <span className="font-mono text-sm text-slate-500">{r.key}</span>
              <RequestStatusBadge status={r.status} />
              <EnvBadge env={r.environment} />
              <PriorityBadge priority={r.priority} />
            </div>
            <h1 className="text-xl font-semibold text-slate-900">{r.title}</h1>
            <p className="mt-1 text-xs text-slate-500">Raised by {r.requester?.name} · {fmtDateTime(r.createdAt)}</p>
          </div>
          {permissions.canEdit && <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditing(true)}>Edit</Button>}
        </div>
        <div className="mt-5 border-t border-slate-100 pt-4"><Stepper status={r.status} /></div>
        {actions.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-brand-50/60 p-3">
            <span className="mr-1 text-xs font-medium text-slate-600">Your actions:</span>
            {actions.map((a) => {
              const st = ACTION_STYLE[a.name] || { variant: 'primary' };
              return <Button key={a.name} size="sm" variant={st.variant} icon={st.icon} onClick={() => { setPending(a); setComment(''); }}>{a.label}</Button>;
            })}
          </div>
        )}
        {r.status === 'CHANGES_REQUESTED' && decisions.at(-1) && (
          <div className="mt-3 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800">
            <b>Changes requested by {decisions.at(-1).by?.name}:</b> {decisions.at(-1).comment}
          </div>
        )}
        {r.status === 'REJECTED' && decisions.at(-1) && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <b>Rejected by {decisions.at(-1).by?.name}:</b> {decisions.at(-1).comment}
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          <div className="card space-y-4 p-5">
            <Section title="Description">{r.description}</Section>
            <Section title="Business justification">{r.justification}</Section>
            <Section title="Reason for change">{r.reason}</Section>
            {(r.currentValue || r.proposedValue) && (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg bg-red-50 p-3"><p className="text-[11px] font-semibold uppercase text-red-700">Current</p><p className="font-mono text-xs">{r.currentValue || '—'}</p></div>
                <div className="rounded-lg bg-emerald-50 p-3"><p className="text-[11px] font-semibold uppercase text-emerald-700">Proposed</p><p className="font-mono text-xs">{r.proposedValue || '—'}</p></div>
              </div>
            )}
            <Section title="Resource requirements">{r.resourceRequirements}</Section>
            <Section title="Additional information">{r.additionalInfo}</Section>
            <Section title="Implementation plan">{r.implementationPlan}</Section>
            <div className="grid gap-4 md:grid-cols-2">
              <Section title="Rollback plan">{r.rollbackPlan}</Section>
              <Section title="Testing plan">{r.testingPlan}</Section>
            </div>
          </div>

          {['APPROVED', 'IN_PROGRESS', 'VERIFICATION', 'VERIFIED', 'CLOSED'].includes(r.status) && (
            <div className="card space-y-4 p-5">
              <h3 className="text-sm font-semibold text-slate-700">Implementation & verification</h3>
              {permissions.canEditNotes ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <NotesEditor request={r} field="implementationNotes" label="Implementation notes" onSaved={() => reload(true)} />
                  <NotesEditor request={r} field="verificationNotes" label="Verification notes" onSaved={() => reload(true)} />
                  {r.type === 'CMR' && <NotesEditor request={r} field="deploymentNotes" label="Deployment notes" onSaved={() => reload(true)} />}
                  {r.type === 'CMR' && <NotesEditor request={r} field="rollbackInfo" label="Rollback information" onSaved={() => reload(true)} />}
                </div>
              ) : (
                <div className="space-y-3">
                  <Section title="Implementation notes">{r.implementationNotes || '—'}</Section>
                  <Section title="Verification notes">{r.verificationNotes || '—'}</Section>
                  <Section title="Deployment notes">{r.deploymentNotes}</Section>
                  <Section title="Rollback information">{r.rollbackInfo}</Section>
                </div>
              )}
            </div>
          )}

          {r.type === 'CMR' && (
            <div className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700"><Rocket className="h-4 w-4" /> Deployments ({deployments.length})</h3>
                {['APPROVED', 'IN_PROGRESS', 'VERIFICATION', 'VERIFIED'].includes(r.status) && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setDeploying(true)}>Record deployment</Button>}
              </div>
              {deployments.length === 0 ? <p className="text-sm text-slate-400">No deployments recorded.</p> : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {deployments.map((d) => (
                    <li key={d._id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="font-mono text-xs text-slate-500">{d.key}</span>
                      <span className="font-medium">{d.version}</span>
                      <EnvBadge env={d.environment} />
                      <DeployStatusBadge status={d.status} />
                      {d.rollbackStatus !== 'NOT_REQUIRED' && <Badge className="bg-orange-50 text-orange-700">{humanize(d.rollbackStatus)}</Badge>}
                      <span className="ml-auto text-xs text-slate-400">{d.deployedBy?.name} · {fmtDate(d.deployedAt || d.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="card p-5">
            <Attachments endpoint={`/requests/${r._id}`} attachments={r.attachments} onChange={() => reload(true)} />
          </div>

          <div className="card p-5">
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'comments', label: 'Discussion' }, { value: 'timeline', label: 'Status & approval history', count: r.timeline.length }, { value: 'activity', label: 'Change history' }]} />
            {tab === 'comments' && <Comments entityType="REQUEST" entityId={r._id} />}
            {tab === 'activity' && <ActivityTimeline items={activity} />}
            {tab === 'timeline' && (
              <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                {r.timeline.map((t) => (
                  <li key={t._id} className="relative">
                    <span className={cn('absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-surface', TIMELINE_COLOR[t.action] || 'bg-brand-500')} />
                    <p className="text-sm">
                      <b>{t.by?.name}</b> <span className="text-xs text-slate-500">({ROLES[t.role] || t.role})</span> — {humanize(t.action)}
                      {t.toStatus && <> → <RequestStatusBadge status={t.toStatus} /></>}
                      {t.isDecision && <Badge className="ml-1 bg-slate-800 text-slate-50">Decision</Badge>}
                    </p>
                    {t.comment && <p className="mt-1 rounded-md bg-slate-50 px-2 py-1 text-sm text-slate-600">“{t.comment}”</p>}
                    <p className="text-[11px] text-slate-400">{fmtDateTime(t.at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="card divide-y divide-slate-100 p-4 text-sm">
            <div className="flex items-center justify-between py-2"><span className="text-xs text-slate-500">Requester</span><span className="flex items-center gap-1.5"><Avatar user={r.requester} size="sm" />{r.requester?.name}</span></div>
            <div className="py-2">
              <p className="mb-1 text-xs text-slate-500">Reviewer</p>
              {isManager && !['CLOSED', 'REJECTED'].includes(r.status) ? (
                <Select className="py-1.5" value={r.reviewer?._id || ''} onChange={(e) => assign('reviewer', e.target.value)} placeholder="Any manager"
                  options={members.filter((m) => ['ADMIN', 'MANAGER'].includes(m.role) && m._id !== r.requester?._id).map((m) => ({ value: m._id, label: m.name }))} />
              ) : <span className="flex items-center gap-1.5">{r.reviewer ? <><Avatar user={r.reviewer} size="sm" />{r.reviewer.name}</> : 'Any manager'}</span>}
            </div>
            <div className="py-2">
              <p className="mb-1 text-xs text-slate-500">{assigneeLabel}</p>
              {permissions.canAssign && !['CLOSED', 'REJECTED'].includes(r.status) ? (
                <Select className="py-1.5" value={r.assignee?._id || ''} onChange={(e) => assign('assignee', e.target.value)} placeholder="Unassigned" options={assigneeOptions.map((m) => ({ value: m._id, label: m.name }))} />
              ) : <span className="flex items-center gap-1.5">{r.assignee ? <><Avatar user={r.assignee} size="sm" />{r.assignee.name}</> : 'Unassigned'}</span>}
            </div>
            <div className="flex justify-between py-2"><span className="text-xs text-slate-500">Category</span><span>{CATEGORIES[r.type][r.category] || humanize(r.category)}</span></div>
            {r.affectedService && <div className="flex justify-between py-2"><span className="text-xs text-slate-500">Affected service</span><span className="font-mono text-xs">{r.affectedService}</span></div>}
            {r.riskLevel && <div className="flex justify-between py-2"><span className="text-xs text-slate-500">Risk / Impact</span><span>{RISK_LEVELS[r.riskLevel]} / {RISK_LEVELS[r.impactLevel]}</span></div>}
            <div className="flex justify-between py-2"><span className="text-xs text-slate-500">{r.type === 'CMR' ? 'Deployment date' : 'Required date'}</span><span>{fmtDate(r.requestedDate)}</span></div>
            {r.project && <div className="flex justify-between py-2"><span className="text-xs text-slate-500">Project</span><Link className="text-brand-700 hover:underline" to={`/projects/${r.project._id}`}>{r.project.key}</Link></div>}
            {r.decidedAt && <div className="flex justify-between py-2"><span className="text-xs text-slate-500">Decided</span><span className="text-xs">{fmtDateTime(r.decidedAt)}</span></div>}
            {r.closedAt && <div className="flex justify-between py-2"><span className="text-xs text-slate-500">Closed</span><span className="text-xs">{fmtDateTime(r.closedAt)}</span></div>}
          </div>
          {decisions.length > 0 && (
            <div className="card p-4">
              <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Approval decisions</h3>
              <ul className="space-y-2">
                {decisions.map((d) => (
                  <li key={d._id} className="text-sm">
                    <span className={cn('font-medium', d.action === 'approve' ? 'text-emerald-700' : d.action === 'reject' ? 'text-red-700' : 'text-orange-700')}>{humanize(d.action)}</span>{' '}
                    by {d.by?.name} <span className="text-xs text-slate-400">· {timeAgo(d.at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {r.linkedIssues?.length > 0 && (
            <div className="card p-4">
              <h3 className="mb-2 text-xs font-semibold uppercase text-slate-500">Linked development tickets</h3>
              <ul className="space-y-1.5">
                {r.linkedIssues.map((i) => (
                  <li key={i._id} className="flex items-center gap-2 text-sm">
                    <TypeDot type={i.type} />
                    <Link to={`/issues/${i.key}`} className="font-mono text-xs text-brand-700 hover:underline">{i.key}</Link>
                    <span className="flex-1 truncate">{i.title}</span>
                    <StatusBadge status={i.status} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      <RequestFormModal open={editing} onClose={() => setEditing(false)} type={r.type} request={r} onSaved={() => reload(true)} />
      <DeploymentFormModal open={deploying} onClose={() => setDeploying(false)} defaults={{ request: r._id, environment: r.environment }} onSaved={() => reload(true)} />
      <Modal open={!!pending} onClose={() => setPending(null)} title={`${pending?.label} – ${r.key}`} size="sm"
        footer={<><Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button><Button variant={ACTION_STYLE[pending?.name]?.variant || 'primary'} onClick={doAction} loading={acting}>{pending?.label}</Button></>}>
        <Field label={pending?.name === 'reject' ? 'Rejection reason' : 'Comment'} required={pending?.requireComment}
          hint={pending?.decision ? 'Your decision, comment and timestamp are permanently recorded.' : undefined}>
          <textarea className="input" rows={4} autoFocus value={comment} onChange={(e) => setComment(e.target.value)}
            placeholder={pending?.name === 'reject' ? 'Explain why this request is rejected…' : pending?.name === 'request_changes' ? 'What should the requester change?' : 'Optional comment'} />
        </Field>
      </Modal>
    </div>
  );
}
