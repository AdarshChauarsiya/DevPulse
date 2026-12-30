import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search, X, ListTodo } from 'lucide-react';
import { useFetch, useSocketEvent, useDebounce, useMembers } from '../lib/hooks';
import { PageHeader, Button, Spinner, EmptyState, Select, Avatar, Pagination } from '../components/ui';
import { StatusBadge, PriorityBadge, TypeDot } from '../components/badges';
import IssueFormModal from '../components/IssueFormModal';
import { ISSUE_TYPES, STATUSES, PRIORITIES } from '../lib/constants';
import { cleanParams, cn, fmtDate, isOverdue, timeAgo } from '../lib/utils';

const FILTER_KEYS = ['project', 'status', 'priority', 'type', 'assignee', 'sort', 'from', 'to', 'overdue', 'excludeDone'];

export default function Issues() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const debounced = useDebounce(search);
  const [creating, setCreating] = useState(false);
  const page = Number(params.get('page') || 1);
  const members = useMembers();
  const { data: projData } = useFetch('/projects');

  const query = useMemo(() => {
    const q = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || '']));
    return cleanParams({ ...q, search: debounced, page, limit: 25 });
  }, [params, debounced, page]);
  const { data, loading, reload } = useFetch('/issues', query);
  useSocketEvent('issue:changed', () => reload(true));

  const setFilter = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    next.delete('page');
    setParams(next, { replace: true });
  };
  const active = FILTER_KEYS.filter((k) => params.get(k) && k !== 'sort').length + (search ? 1 : 0);

  return (
    <div>
      <PageHeader title="Issues & Tickets" subtitle="All tasks, bugs, stories, epics and CMR tickets across projects."
        actions={<Button icon={Plus} onClick={() => setCreating(true)}>Create ticket</Button>} />

      <div className="card mb-4 p-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="Search by ticket ID, title or label" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select className="w-44" value={params.get('project') || ''} onChange={(e) => setFilter('project', e.target.value)} placeholder="All projects" options={(projData?.projects || []).map((p) => ({ value: p._id, label: `${p.key} – ${p.name}` }))} />
          <Select className="w-36" value={params.get('status') || ''} onChange={(e) => setFilter('status', e.target.value)} placeholder="Any status" options={STATUSES} />
          <Select className="w-36" value={params.get('priority') || ''} onChange={(e) => setFilter('priority', e.target.value)} placeholder="Any priority" options={PRIORITIES} />
          <Select className="w-32" value={params.get('type') || ''} onChange={(e) => setFilter('type', e.target.value)} placeholder="Any type" options={ISSUE_TYPES} />
          <Select className="w-40" value={params.get('assignee') || ''} onChange={(e) => setFilter('assignee', e.target.value)} placeholder="Any assignee"
            options={[{ value: 'me', label: 'Assigned to me' }, { value: 'unassigned', label: 'Unassigned' }, ...members.map((m) => ({ value: m._id, label: m.name }))]} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <label className="text-xs text-slate-500">Created</label>
          <input type="date" className="input w-36 py-1.5" value={params.get('from') || ''} onChange={(e) => setFilter('from', e.target.value)} />
          <span className="text-slate-400">→</span>
          <input type="date" className="input w-36 py-1.5" value={params.get('to') || ''} onChange={(e) => setFilter('to', e.target.value)} />
          <label className="ml-2 flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={params.get('overdue') === 'true'} onChange={(e) => setFilter('overdue', e.target.checked ? 'true' : '')} /> Overdue only
          </label>
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={params.get('excludeDone') === 'true'} onChange={(e) => setFilter('excludeDone', e.target.checked ? 'true' : '')} /> Hide done
          </label>
          <div className="ml-auto flex items-center gap-2">
            <Select className="w-40 py-1.5" value={params.get('sort') || 'latest'} onChange={(e) => setFilter('sort', e.target.value)}
              options={[{ value: 'latest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'updated', label: 'Recently updated' }, { value: 'due', label: 'Due date' }]} />
            {active > 0 && (
              <Button variant="ghost" size="sm" icon={X} onClick={() => { setSearch(''); setParams({}, { replace: true }); }}>Clear ({active})</Button>
            )}
          </div>
        </div>
      </div>

      <div className="card overflow-hidden">
        {loading && !data ? (
          <Spinner />
        ) : !data?.items.length ? (
          <EmptyState icon={ListTodo} title="No tickets match" description="Try adjusting the filters or create a new ticket." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="table-th">Key</th>
                  <th className="table-th">Title</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Priority</th>
                  <th className="table-th">Assignee</th>
                  <th className="table-th">Sprint</th>
                  <th className="table-th">Due</th>
                  <th className="table-th">Updated</th>
                </tr>
              </thead>
              <tbody className={cn('divide-y divide-slate-100', loading && 'opacity-60')}>
                {data.items.map((i) => (
                  <tr key={i._id} className="hover:bg-slate-50">
                    <td className="table-td whitespace-nowrap">
                      <Link to={`/issues/${i.key}`} className="flex items-center gap-2 font-mono text-xs font-medium text-brand-700 hover:underline">
                        <TypeDot type={i.type} /> {i.key}
                      </Link>
                    </td>
                    <td className="table-td max-w-md">
                      <Link to={`/issues/${i.key}`} className="line-clamp-1 hover:text-brand-700">{i.title}</Link>
                      {i.labels?.length > 0 && (
                        <div className="mt-0.5 flex gap-1">{i.labels.slice(0, 3).map((l) => <span key={l} className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-600">{l}</span>)}</div>
                      )}
                    </td>
                    <td className="table-td"><StatusBadge status={i.status} /></td>
                    <td className="table-td"><PriorityBadge priority={i.priority} /></td>
                    <td className="table-td">
                      <div className="flex items-center gap-2 whitespace-nowrap"><Avatar user={i.assignee} size="sm" /><span className="text-xs">{i.assignee?.name || 'Unassigned'}</span></div>
                    </td>
                    <td className="table-td whitespace-nowrap text-xs text-slate-500">{i.sprint?.name || 'Backlog'}</td>
                    <td className={cn('table-td whitespace-nowrap text-xs', isOverdue(i.dueDate, i.status) ? 'font-medium text-red-600' : 'text-slate-500')}>{i.dueDate ? fmtDate(i.dueDate, 'dd MMM') : '—'}</td>
                    <td className="table-td whitespace-nowrap text-xs text-slate-400">{timeAgo(i.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(p) => { const n = new URLSearchParams(params); n.set('page', p); setParams(n); }} />}
      </div>
      <IssueFormModal open={creating} onClose={() => setCreating(false)} defaults={params.get('project') ? { project: params.get('project') } : {}} onSaved={() => reload(true)} />
    </div>
  );
}
