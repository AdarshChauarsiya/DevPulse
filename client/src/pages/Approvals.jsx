import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Check, X, MessageSquareWarning, ShieldCheck, Clock, CheckCircle2, XCircle, AlertCircle, History, Eye } from 'lucide-react';
import { useFetch, useSocketEvent } from '../lib/hooks';
import { useAuth } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { PageHeader, Button, Spinner, EmptyState, Select, Avatar, Pagination, Tabs, StatCard, Modal, Field } from '../components/ui';
import { RequestStatusBadge, RequestTypeBadge, EnvBadge, PriorityBadge } from '../components/badges';
import { REQUEST_TYPES, PRIORITIES, RISK_LEVELS, ROLES } from '../lib/constants';
import { cn, fmtDateTime, humanize, timeAgo } from '../lib/utils';

const DECISION = {
  approve: { label: 'Approve', variant: 'success', icon: Check, color: 'text-emerald-700' },
  reject: { label: 'Reject', variant: 'danger', icon: X, color: 'text-red-700' },
  request_changes: { label: 'Request changes', variant: 'warning', icon: MessageSquareWarning, color: 'text-orange-700' },
};

function DecisionModal({ target, onClose, onDone }) {
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  if (!target) return null;
  const d = DECISION[target.action];
  const required = target.action !== 'approve';
  const submit = async () => {
    if (required && !comment.trim()) return toast.error(target.action === 'reject' ? 'A rejection reason is mandatory' : 'Please describe the changes needed');
    setSaving(true);
    try {
      await api.post(`/requests/${target.request._id}/transition`, { action: target.action, comment });
      toast.success(`${target.request.key}: ${d.label.toLowerCase()} recorded`);
      setComment('');
      onDone();
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={`${d.label} ${target.request.key}`} size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={d.variant} icon={d.icon} onClick={submit} loading={saving}>{d.label}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{target.request.title}</p>
      <Field label={target.action === 'reject' ? 'Rejection reason' : 'Approval comment'} required={required} hint="Decision, comment and timestamp are stored permanently.">
        <textarea className="input" rows={4} autoFocus value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
    </Modal>
  );
}

function RequestCard({ r, pending, onDecide, me }) {
  const own = r.requester?._id === me;
  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <RequestTypeBadge type={r.type} />
            <Link to={`/requests/${r._id}`} className="font-mono text-xs font-medium text-brand-700 hover:underline">{r.key}</Link>
            <RequestStatusBadge status={r.status} />
            <EnvBadge env={r.environment} />
            <PriorityBadge priority={r.priority} />
            {r.riskLevel && <span className="text-xs text-slate-500">Risk: <b>{RISK_LEVELS[r.riskLevel]}</b></span>}
          </div>
          <Link to={`/requests/${r._id}`} className="font-medium text-slate-900 hover:text-brand-700">{r.title}</Link>
          <p className="mt-1 line-clamp-2 text-sm text-slate-500">{r.justification || r.reason || r.description}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><Avatar user={r.requester} size="xs" />{r.requester?.name}</span>
            <span>Submitted {timeAgo(r.createdAt)}</span>
            {r.reviewer && <span>Reviewer: {r.reviewer.name}</span>}
            {r.lastDecision && (
              <span className={DECISION[r.lastDecision.action]?.color}>
                {humanize(r.lastDecision.action)} by {r.lastDecision.by?.name} · {timeAgo(r.lastDecision.at)}
                {r.lastDecision.comment && <> – “{r.lastDecision.comment.slice(0, 80)}”</>}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Link to={`/requests/${r._id}`}><Button size="sm" variant="secondary" icon={Eye}>Details</Button></Link>
          {pending && (own ? (
            <span className="rounded-md bg-slate-100 px-2 py-1.5 text-xs text-slate-500">Your own request – another manager must review</span>
          ) : (
            Object.entries(DECISION).map(([action, d]) => <Button key={action} size="sm" variant={d.variant} icon={d.icon} onClick={() => onDecide({ request: r, action })}>{d.label}</Button>)
          ))}
        </div>
      </div>
    </div>
  );
}

function HistoryTable() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState('');
  const { data, loading } = useFetch('/approvals/history', { page, limit: 20, type });
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 p-3">
        <p className="text-sm text-slate-500">Every approval decision, permanently retained.</p>
        <Select className="w-40" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} placeholder="All types" options={REQUEST_TYPES} />
      </div>
      {loading && !data ? <Spinner /> : !data?.items.length ? <EmptyState icon={History} title="No decisions yet" /> : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr><th className="table-th">When</th><th className="table-th">Request</th><th className="table-th">Decision</th><th className="table-th">By</th><th className="table-th">Comment</th><th className="table-th">Requester</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((h) => (
                <tr key={`${h.requestId}-${h.at}`} className="hover:bg-slate-50">
                  <td className="table-td whitespace-nowrap text-xs text-slate-500">{fmtDateTime(h.at)}</td>
                  <td className="table-td"><Link to={`/requests/${h.requestId}`} className="flex items-center gap-2"><RequestTypeBadge type={h.type} /><span className="font-mono text-xs text-brand-700">{h.key}</span><span className="line-clamp-1 max-w-[220px] text-sm">{h.title}</span></Link></td>
                  <td className={cn('table-td whitespace-nowrap font-medium', DECISION[h.action]?.color)}>{humanize(h.action)}</td>
                  <td className="table-td whitespace-nowrap text-sm">{h.by?.name} <span className="text-xs text-slate-400">({ROLES[h.role] || h.role})</span></td>
                  <td className="table-td max-w-xs text-sm text-slate-600">{h.comment || '—'}</td>
                  <td className="table-td whitespace-nowrap text-sm">{h.requester?.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />}
    </div>
  );
}

export default function Approvals() {
  const me = useAuth((s) => s.user?._id);
  const [tab, setTab] = useState('pending');
  const [type, setType] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState(null);
  const { data: summary, reload: reloadSummary } = useFetch('/approvals/summary');
  const { data, loading, reload } = useFetch('/approvals', { tab, type, priority, page, limit: 15 }, { enabled: tab !== 'history' });
  useSocketEvent('request:changed', () => { reload(true); reloadSummary(true); });
  const refresh = () => { reload(true); reloadSummary(true); };
  const s = summary || {};

  return (
    <div>
      <PageHeader title="Manager Approval Dashboard" subtitle="Review CMRs, MCRs and infrastructure requests. You cannot approve requests you raised yourself." />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Pending approvals" value={s.pending} icon={Clock} tone="amber" onClick={() => setTab('pending')} />
        <StatCard label="Pending CMRs" value={s.pendingByType?.CMR} icon={ShieldCheck} tone="brand" onClick={() => { setTab('pending'); setType('CMR'); }} />
        <StatCard label="Pending MCRs" value={s.pendingByType?.MCR} icon={ShieldCheck} tone="brand" onClick={() => { setTab('pending'); setType('MCR'); }} />
        <StatCard label="Pending infra" value={s.pendingByType?.INFRA} icon={ShieldCheck} tone="blue" onClick={() => { setTab('pending'); setType('INFRA'); }} />
        <StatCard label="Approved" value={s.approved} icon={CheckCircle2} tone="green" onClick={() => setTab('approved')} />
        <StatCard label="Rejected" value={s.rejected} icon={XCircle} tone="red" onClick={() => setTab('rejected')} />
        <StatCard label="Changes requested" value={s.changes} icon={AlertCircle} tone="slate" onClick={() => setTab('changes')} />
      </div>
      <Tabs value={tab} onChange={(v) => { setTab(v); setPage(1); }}
        tabs={[
          { value: 'pending', label: 'Pending', count: s.pending },
          { value: 'approved', label: 'Approved', count: s.approved },
          { value: 'rejected', label: 'Rejected', count: s.rejected },
          { value: 'changes', label: 'Changes requested', count: s.changes },
          { value: 'history', label: 'Approval history' },
        ]} />
      {tab === 'history' ? <HistoryTable /> : (
        <>
          <div className="mb-3 flex gap-2">
            <Select className="w-44" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} placeholder="All request types" options={Object.fromEntries(Object.entries(REQUEST_TYPES).map(([k, v]) => [k, v.name]))} />
            <Select className="w-40" value={priority} onChange={(e) => { setPriority(e.target.value); setPage(1); }} placeholder="Any priority" options={PRIORITIES} />
          </div>
          {loading && !data ? <Spinner /> : !data?.items.length ? (
            <div className="card"><EmptyState icon={ShieldCheck} title={tab === 'pending' ? 'All caught up!' : 'Nothing here'} description={tab === 'pending' ? 'There are no requests waiting for approval.' : undefined} /></div>
          ) : (
            <div className="space-y-3">
              {data.items.map((r) => <RequestCard key={r._id} r={r} pending={tab === 'pending'} onDecide={setDeciding} me={me} />)}
              <div className="card"><Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} /></div>
            </div>
          )}
        </>
      )}
      <DecisionModal target={deciding} onClose={() => setDeciding(null)} onDone={refresh} />
    </div>
  );
}
