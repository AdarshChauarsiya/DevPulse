import { useState } from 'react';
import { Link } from 'react-router-dom';
import { History, Search } from 'lucide-react';
import { useFetch, useSocketEvent, useDebounce, useMembers } from '../lib/hooks';
import { PageHeader, Spinner, EmptyState, Select, Avatar, Pagination, Badge } from '../components/ui';
import { cleanParams, fmtDateTime, humanize } from '../lib/utils';

const ENTITY_TYPES = { ISSUE: 'Tickets', REQUEST: 'Requests (CMR/MCR/Infra)', PROJECT: 'Projects', SPRINT: 'Sprints', DEPLOYMENT: 'Deployments', WORKSPACE: 'Workspace' };
const ENTITY_COLOR = { ISSUE: 'bg-sky-50 text-sky-700', REQUEST: 'bg-amber-50 text-amber-800', PROJECT: 'bg-indigo-50 text-indigo-700', SPRINT: 'bg-emerald-50 text-emerald-700', DEPLOYMENT: 'bg-pink-50 text-pink-700', WORKSPACE: 'bg-slate-100 text-slate-700' };

function entityLink(a) {
  if (a.entityType === 'ISSUE' && a.action !== 'DELETED') return `/issues/${a.entityKey}`;
  if (a.entityType === 'REQUEST') return `/requests/${a.entityId}`;
  if (a.entityType === 'PROJECT') return `/projects/${a.entityId}`;
  if (a.entityType === 'DEPLOYMENT') return '/deployments';
  if (a.entityType === 'SPRINT') return '/sprints';
  return null;
}

export default function ActivityLogs() {
  const members = useMembers();
  const [f, setF] = useState({ entityType: '', actor: '', from: '', to: '', decisions: '', sort: 'latest' });
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const [page, setPage] = useState(1);
  const { data, loading, reload } = useFetch('/activity', cleanParams({ ...f, search: debounced, page, limit: 30 }));
  useSocketEvent('activity:new', () => page === 1 && reload(true));
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 'true' : '') : e.target.value }); setPage(1); };

  return (
    <div>
      <PageHeader title="Activity & Audit Logs" subtitle="Immutable record of who did what and when – tickets, approvals, requests, deployments and membership changes." />
      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search messages or IDs (e.g. TEAM-101)" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Select className="w-52" value={f.entityType} onChange={set('entityType')} placeholder="All modules" options={ENTITY_TYPES} />
        <Select className="w-44" value={f.actor} onChange={set('actor')} placeholder="All users" options={members.map((m) => ({ value: m._id, label: m.name }))} />
        <input type="date" className="input w-36" value={f.from} onChange={set('from')} />
        <input type="date" className="input w-36" value={f.to} onChange={set('to')} />
        <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={f.decisions === 'true'} onChange={set('decisions')} /> Manager decisions only</label>
        <Select className="w-36" value={f.sort} onChange={set('sort')} options={[{ value: 'latest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }]} />
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !data?.items.length ? <EmptyState icon={History} title="No activity found" /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr><th className="table-th">Timestamp</th><th className="table-th">Actor</th><th className="table-th">Module</th><th className="table-th">Reference</th><th className="table-th">Action</th><th className="table-th">Details</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((a) => {
                  const link = entityLink(a);
                  return (
                    <tr key={a._id} className="hover:bg-slate-50">
                      <td className="table-td whitespace-nowrap font-mono text-xs text-slate-500">{fmtDateTime(a.createdAt)}</td>
                      <td className="table-td"><div className="flex items-center gap-2 whitespace-nowrap text-sm"><Avatar user={a.actor} size="sm" />{a.actor?.name || 'System'}</div></td>
                      <td className="table-td"><Badge className={ENTITY_COLOR[a.entityType]}>{humanize(a.entityType)}</Badge></td>
                      <td className="table-td whitespace-nowrap font-mono text-xs">{link && a.entityKey ? <Link to={link} className="text-brand-700 hover:underline">{a.entityKey}</Link> : a.entityKey || '—'}</td>
                      <td className="table-td whitespace-nowrap text-xs text-slate-600">{humanize(a.action)}</td>
                      <td className="table-td text-sm text-slate-700">{a.message}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />}
      </div>
    </div>
  );
}
