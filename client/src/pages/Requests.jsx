import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search, GitPullRequestArrow, Server, Wrench } from 'lucide-react';
import { useFetch, useSocketEvent, useDebounce } from '../lib/hooks';
import { PageHeader, Button, Spinner, EmptyState, Select, Avatar, Pagination, Tabs } from '../components/ui';
import { RequestStatusBadge, PriorityBadge, EnvBadge } from '../components/badges';
import RequestFormModal from '../components/RequestFormModal';
import { REQUEST_TYPES, REQUEST_STATUSES, ENVIRONMENTS, PRIORITIES, CATEGORIES, RISK_LEVELS } from '../lib/constants';
import { cleanParams, fmtDate, timeAgo, cn } from '../lib/utils';

const ICONS = { CMR: GitPullRequestArrow, INFRA: Server, MCR: Wrench };
const DESCRIPTIONS = {
  CMR: 'Production and application changes with risk assessment, rollback plan and multi-step approval.',
  INFRA: 'Request databases, caches, buckets, servers, access and network changes from the Infra team.',
  MCR: 'Lightweight approval for small configuration changes – timeouts, cron schedules, env vars, feature flags.',
};

export default function Requests({ type }) {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const [creating, setCreating] = useState(false);
  const scope = params.get('scope') || 'all';
  const get = (k) => params.get(k) || '';

  const query = useMemo(
    () => cleanParams({ type, status: get('status'), environment: get('environment'), priority: get('priority'), category: get('category'), sort: get('sort'), search: debounced, mine: scope === 'mine' ? 'true' : '', assignedToMe: scope === 'assigned' ? 'true' : '', page: get('page') || 1, limit: 20 }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [type, params, debounced, scope]
  );
  const { data, loading, reload } = useFetch('/requests', query);
  useSocketEvent('request:changed', (p) => (p.reconnect || p.type === type) && reload(true));

  const setFilter = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  const Icon = ICONS[type];

  return (
    <div key={type}>
      <PageHeader title={`${REQUEST_TYPES[type].name}s`} subtitle={DESCRIPTIONS[type]}
        actions={<Button icon={Plus} onClick={() => setCreating(true)}>New {REQUEST_TYPES[type].label}</Button>} />
      <Tabs value={scope} onChange={(v) => setFilter('scope', v === 'all' ? '' : v)}
        tabs={[{ value: 'all', label: 'All requests' }, { value: 'mine', label: 'Raised by me' }, { value: 'assigned', label: 'Assigned to me' }]} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search by ID, title or service" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select className="w-44" value={get('status')} onChange={(e) => setFilter('status', e.target.value)} placeholder="Any status" options={REQUEST_STATUSES} />
        <Select className="w-36" value={get('environment')} onChange={(e) => setFilter('environment', e.target.value)} placeholder="Any env" options={ENVIRONMENTS} />
        <Select className="w-36" value={get('priority')} onChange={(e) => setFilter('priority', e.target.value)} placeholder="Any priority" options={PRIORITIES} />
        <Select className="w-48" value={get('category')} onChange={(e) => setFilter('category', e.target.value)} placeholder="Any category" options={CATEGORIES[type]} />
        <Select className="w-36" value={get('sort') || 'latest'} onChange={(e) => setFilter('sort', e.target.value)} options={[{ value: 'latest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !data?.items.length ? (
          <EmptyState icon={Icon} title="No requests found" description="Raise a new request or adjust filters." action={<Button icon={Plus} onClick={() => setCreating(true)}>New {REQUEST_TYPES[type].label}</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="table-th">ID</th>
                  <th className="table-th">Title</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Environment</th>
                  {type === 'CMR' && <th className="table-th">Risk</th>}
                  <th className="table-th">Priority</th>
                  <th className="table-th">Requester</th>
                  <th className="table-th">{type === 'CMR' ? 'Deploy date' : 'Required by'}</th>
                  <th className="table-th">Created</th>
                </tr>
              </thead>
              <tbody className={cn('divide-y divide-slate-100', loading && 'opacity-60')}>
                {data.items.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50">
                    <td className="table-td whitespace-nowrap"><Link to={`/requests/${r._id}`} className="font-mono text-xs font-medium text-brand-700 hover:underline">{r.key}</Link></td>
                    <td className="table-td max-w-sm">
                      <Link to={`/requests/${r._id}`} className="line-clamp-1 hover:text-brand-700">{r.title}</Link>
                      <p className="text-[11px] text-slate-400">{CATEGORIES[type][r.category] || r.category}{r.affectedService && ` · ${r.affectedService}`}</p>
                    </td>
                    <td className="table-td"><RequestStatusBadge status={r.status} /></td>
                    <td className="table-td"><EnvBadge env={r.environment} /></td>
                    {type === 'CMR' && <td className="table-td text-xs">{RISK_LEVELS[r.riskLevel] || '—'}</td>}
                    <td className="table-td"><PriorityBadge priority={r.priority} /></td>
                    <td className="table-td"><div className="flex items-center gap-2 whitespace-nowrap text-xs"><Avatar user={r.requester} size="sm" />{r.requester?.name}</div></td>
                    <td className="table-td whitespace-nowrap text-xs text-slate-500">{fmtDate(r.requestedDate, 'dd MMM')}</td>
                    <td className="table-td whitespace-nowrap text-xs text-slate-400">{timeAgo(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => setFilter('page', String(p))} />}
      </div>
      <RequestFormModal open={creating} onClose={() => setCreating(false)} type={type} onSaved={() => reload(true)} />
    </div>
  );
}
