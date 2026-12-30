import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Plus, Rocket, Search, Pencil } from 'lucide-react';
import { useFetch, useSocketEvent, useDebounce } from '../lib/hooks';
import { useRole } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { PageHeader, Button, Spinner, EmptyState, Select, Avatar, Pagination, Modal, Field, Badge } from '../components/ui';
import { EnvBadge, DeployStatusBadge } from '../components/badges';
import { ENVIRONMENTS, DEPLOYMENT_STATUSES, ROLLBACK_STATUSES } from '../lib/constants';
import { cleanParams, fmtDateTime, toInputDate, humanize } from '../lib/utils';

export function DeploymentFormModal({ open, onClose, deployment, defaults = {}, onSaved }) {
  const blank = { request: '', service: '', environment: 'STAGING', version: '', status: 'PLANNED', rollbackStatus: 'NOT_REQUIRED', notes: '', deployedAt: '', note: '' };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const { data: cmrData } = useFetch('/requests', { type: 'CMR', status: 'APPROVED,IN_PROGRESS,VERIFICATION,VERIFIED,CLOSED', limit: 100 }, { enabled: open });
  useEffect(() => {
    if (!open) return;
    setForm(deployment ? {
      request: deployment.request?._id || '', service: deployment.service || '', environment: deployment.environment, version: deployment.version,
      status: deployment.status, rollbackStatus: deployment.rollbackStatus, notes: deployment.notes || '', deployedAt: toInputDate(deployment.deployedAt), note: '',
    } : { ...blank, ...defaults });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deployment]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async () => {
    setSaving(true);
    try {
      const { note, ...rest } = form;
      if (deployment) await api.patch(`/deployments/${deployment._id}`, { ...rest, note: note || undefined });
      else await api.post('/deployments', rest);
      toast.success(deployment ? 'Deployment updated' : 'Deployment recorded');
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title={deployment ? `Update ${deployment.key}` : 'Record deployment'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={saving}>{deployment ? 'Save' : 'Record'}</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Linked CMR" className="col-span-2" hint="Production deployments must be linked to an approved CMR">
          <Select value={form.request} onChange={set('request')} placeholder="No CMR" options={(cmrData?.items || []).map((r) => ({ value: r._id, label: `${r.key} – ${r.title}` }))} />
        </Field>
        <Field label="Service"><input className="input" value={form.service} onChange={set('service')} placeholder="auth-service" /></Field>
        <Field label="Version" required><input className="input font-mono" value={form.version} onChange={set('version')} placeholder="v1.8.0" /></Field>
        <Field label="Environment" required><Select value={form.environment} onChange={set('environment')} options={ENVIRONMENTS} /></Field>
        <Field label="Deployment date"><input type="date" className="input" value={form.deployedAt} onChange={set('deployedAt')} /></Field>
        <Field label="Status"><Select value={form.status} onChange={set('status')} options={DEPLOYMENT_STATUSES} /></Field>
        <Field label="Rollback status"><Select value={form.rollbackStatus} onChange={set('rollbackStatus')} options={ROLLBACK_STATUSES} /></Field>
        <Field label="Deployment notes" className="col-span-2"><textarea className="input" rows={3} value={form.notes} onChange={set('notes')} /></Field>
        {deployment && <Field label="History note" className="col-span-2" hint="Added to the deployment history"><input className="input" value={form.note} onChange={set('note')} /></Field>}
      </div>
      <p className="mt-3 text-xs text-slate-500">TeamFlow only tracks deployments – it does not trigger them.</p>
    </Modal>
  );
}

export default function Deployments() {
  const role = useRole();
  const canDeploy = ['ADMIN', 'MANAGER', 'DEVOPS', 'DEVELOPER'].includes(role);
  const [filters, setFilters] = useState({ environment: '', status: '', rollbackStatus: '' });
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const { data, loading, reload } = useFetch('/deployments', cleanParams({ ...filters, search: debounced, page, limit: 20 }));
  useSocketEvent('deployment:changed', () => reload(true));
  const setF = (k) => (e) => { setFilters({ ...filters, [k]: e.target.value }); setPage(1); };

  return (
    <div>
      <PageHeader title="Deployments & Releases" subtitle="Manual deployment tracking linked to CMRs. Full history of status and rollbacks."
        actions={canDeploy && <Button icon={Plus} onClick={() => setEditing({})}>Record deployment</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search by ID, version or service" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select className="w-40" value={filters.environment} onChange={setF('environment')} placeholder="All environments" options={ENVIRONMENTS} />
        <Select className="w-36" value={filters.status} onChange={setF('status')} placeholder="Any status" options={DEPLOYMENT_STATUSES} />
        <Select className="w-40" value={filters.rollbackStatus} onChange={setF('rollbackStatus')} placeholder="Any rollback" options={ROLLBACK_STATUSES} />
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !data?.items.length ? <EmptyState icon={Rocket} title="No deployments recorded" /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr><th className="table-th">ID</th><th className="table-th">Service / version</th><th className="table-th">Environment</th><th className="table-th">Status</th><th className="table-th">Rollback</th><th className="table-th">CMR</th><th className="table-th">Deployed by</th><th className="table-th">Date</th><th className="table-th" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((d) => (
                  <Fragment key={d._id}>
                    <tr className="cursor-pointer hover:bg-slate-50" onClick={() => setExpanded(expanded === d._id ? null : d._id)}>
                      <td className="table-td font-mono text-xs font-medium text-slate-700">{d.key}</td>
                      <td className="table-td"><p className="text-sm font-medium">{d.service || d.project?.name || '—'}</p><p className="font-mono text-xs text-slate-500">{d.version}</p></td>
                      <td className="table-td"><EnvBadge env={d.environment} /></td>
                      <td className="table-td"><DeployStatusBadge status={d.status} /></td>
                      <td className="table-td text-xs">{d.rollbackStatus === 'NOT_REQUIRED' ? <span className="text-slate-400">—</span> : <Badge className="bg-orange-50 text-orange-700">{ROLLBACK_STATUSES[d.rollbackStatus]}</Badge>}</td>
                      <td className="table-td">{d.request ? <Link onClick={(e) => e.stopPropagation()} to={`/requests/${d.request._id}`} className="font-mono text-xs text-brand-700 hover:underline">{d.request.key}</Link> : <span className="text-xs text-slate-400">—</span>}</td>
                      <td className="table-td"><div className="flex items-center gap-1.5 whitespace-nowrap text-xs"><Avatar user={d.deployedBy} size="xs" />{d.deployedBy?.name}</div></td>
                      <td className="table-td whitespace-nowrap text-xs text-slate-500">{fmtDateTime(d.deployedAt || d.createdAt)}</td>
                      <td className="table-td">{canDeploy && <Button size="sm" variant="ghost" icon={Pencil} onClick={(e) => { e.stopPropagation(); setEditing(d); }} />}</td>
                    </tr>
                    {expanded === d._id && (
                      <tr className="bg-slate-50">
                        <td colSpan={9} className="px-6 py-3">
                          {d.notes && <p className="mb-2 text-sm text-slate-700"><b>Notes:</b> {d.notes}</p>}
                          <p className="mb-1 text-xs font-semibold uppercase text-slate-500">History</p>
                          <ul className="space-y-1 text-xs text-slate-600">
                            {d.history.map((h) => <li key={h._id}>{fmtDateTime(h.at)} · <b>{h.by?.name}</b> → {humanize(h.status)}{h.rollbackStatus !== 'NOT_REQUIRED' && ` (${humanize(h.rollbackStatus)})`}{h.note && ` – ${h.note}`}</li>)}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />}
      </div>
      <DeploymentFormModal open={!!editing} onClose={() => setEditing(null)} deployment={editing?._id ? editing : null} onSaved={() => reload(true)} />
    </div>
  );
}
