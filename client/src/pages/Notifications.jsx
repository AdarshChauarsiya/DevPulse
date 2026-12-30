import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { useFetch, useSocketEvent } from '../lib/hooks';
import { useNotifications } from '../store/notificationStore';
import { api } from '../lib/api';
import { PageHeader, Button, Spinner, EmptyState, Avatar, Pagination, Tabs, Select } from '../components/ui';
import { cn, fmtDateTime, timeAgo } from '../lib/utils';

const TYPES = { TASK: 'Tasks', NEW_COMMENT: 'Comments', MENTION: 'Mentions', CMR: 'CMR', INFRA: 'Infra', MCR: 'MCR', SPRINT: 'Sprints', DUE_SOON: 'Due soon', OVERDUE: 'Overdue', DEPLOYMENT: 'Deployments' };

export default function Notifications() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('all');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const store = useNotifications();
  const { data, loading, reload } = useFetch('/notifications', { unread: tab === 'unread' ? 'true' : '', type, page, limit: 20 });
  useSocketEvent('notification:new', () => reload(true));

  const open = async (n) => {
    if (!n.read) await store.markRead(n._id);
    if (n.link) navigate(n.link);
    else reload(true);
  };
  const markAll = async () => { await store.markAll(); reload(true); };
  const remove = async (id) => { await api.delete(`/notifications/${id}`); reload(true); store.fetch(); };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notifications" subtitle="Real-time updates on your tickets, requests, sprints and mentions."
        actions={<Button variant="secondary" icon={CheckCheck} onClick={markAll} disabled={!data?.unread}>Mark all as read</Button>} />
      <div className="flex items-center justify-between">
        <Tabs value={tab} onChange={(v) => { setTab(v); setPage(1); }} tabs={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread', count: data?.unread }]} />
        <Select className="mb-4 w-40" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} placeholder="All types" options={TYPES} />
      </div>
      <div className="card overflow-hidden">
        {loading && !data ? <Spinner /> : !data?.items.length ? <EmptyState icon={Bell} title="No notifications" description="You're all caught up." /> : (
          <ul className="divide-y divide-slate-100">
            {data.items.map((n) => (
              <li key={n._id} className={cn('group flex items-start gap-3 px-4 py-3 hover:bg-slate-50', !n.read && 'bg-brand-50/40')}>
                <span className={cn('mt-2 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand-500')} />
                {n.actor ? <Avatar user={n.actor} size="md" /> : <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100"><Bell className="h-4 w-4 text-amber-600" /></div>}
                <button onClick={() => open(n)} className="min-w-0 flex-1 text-left">
                  <p className={cn('text-sm', !n.read ? 'font-medium text-slate-900' : 'text-slate-700')}>{n.title}</p>
                  {n.message && <p className="mt-0.5 line-clamp-2 text-sm text-slate-500">{n.message}</p>}
                  <p className="mt-1 text-[11px] text-slate-400" title={fmtDateTime(n.createdAt)}>{timeAgo(n.createdAt)}</p>
                </button>
                <button onClick={() => remove(n._id)} className="invisible rounded p-1 text-slate-400 hover:text-red-600 group-hover:visible"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />}
      </div>
    </div>
  );
}
