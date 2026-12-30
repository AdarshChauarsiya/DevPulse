import { Suspense, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate, Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  LayoutDashboard, FolderKanban, ListTodo, Columns3, Timer, GitPullRequestArrow, Server, Wrench, ShieldCheck, Rocket,
  Bell, History, Users, BarChart3, Settings, Search, LogOut, ChevronDown, Menu, X, Plus, Check,
} from 'lucide-react';
import { useAuth, useRole } from '../../store/authStore';
import { useNotifications } from '../../store/notificationStore';
import { connectSocket, disconnectSocket, useSocket } from '../../lib/socket';
import { api } from '../../lib/api';
import { useDebounce } from '../../lib/hooks';
import { Avatar, Spinner } from '../ui';
import { preloadPages } from '../../pages';
import { RoleBadge, TypeDot, RequestTypeBadge } from '../badges';
import { cn, timeAgo } from '../../lib/utils';
import CreateWorkspaceModal from '../CreateWorkspaceModal';
import ThemeToggle from '../ThemeToggle';

const NAV = [
  {
    section: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/issues', label: 'Issues & Tickets', icon: ListTodo },
      { to: '/board', label: 'Kanban Board', icon: Columns3 },
      { to: '/sprints', label: 'Sprints', icon: Timer },
    ],
  },
  {
    section: 'Engineering Requests',
    items: [
      { to: '/requests/cmr', label: 'CMR Requests', icon: GitPullRequestArrow },
      { to: '/requests/infra', label: 'Infrastructure Requests', icon: Server },
      { to: '/requests/mcr', label: 'Minor Change Requests', icon: Wrench },
      { to: '/approvals', label: 'Approvals', icon: ShieldCheck, managers: true, badge: 'approvals' },
      { to: '/deployments', label: 'Deployments', icon: Rocket },
    ],
  },
  {
    section: 'Collaboration',
    items: [
      { to: '/notifications', label: 'Notifications', icon: Bell, badge: 'notifications' },
      { to: '/activity', label: 'Activity Logs', icon: History },
      { to: '/members', label: 'Team Members', icon: Users },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

function Sidebar({ open, onClose, pendingApprovals }) {
  const role = useRole();
  const unread = useNotifications((s) => s.unread);
  const badges = { notifications: unread, approvals: pendingApprovals };
  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-overlay lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-surface transition-transform lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-14 items-center gap-2 border-b border-slate-200 px-4">
          <img src="/logo.svg" className="h-7 w-7" alt="" />
          <span className="text-lg font-bold tracking-tight text-slate-900">TeamFlow</span>
          <button className="ml-auto lg:hidden" onClick={onClose}>
            <X className="h-5 w-5 text-slate-400" />
          </button>
        </div>
        <WorkspaceSwitcher />
        <nav className="flex-1 overflow-y-auto px-3 pb-4">
          {NAV.map((group) => (
            <div key={group.section} className="mt-4">
              <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{group.section}</p>
              {group.items
                .filter((i) => !i.managers || ['ADMIN', 'MANAGER'].includes(role))
                .map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onClose}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition',
                        isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      )
                    }
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {item.badge && badges[item.badge] > 0 && (
                      <span className="ml-auto rounded-full bg-brand-600 px-1.5 text-[10px] font-semibold text-white">{badges[item.badge]}</span>
                    )}
                  </NavLink>
                ))}
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}

function WorkspaceSwitcher() {
  const { workspaces, workspaceId, switchWorkspace } = useAuth();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const current = workspaces.find((w) => w._id === workspaceId);
  return (
    <div className="relative border-b border-slate-200 p-3">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:bg-slate-50">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-brand-500 to-violet-500 text-xs font-bold text-white">
          {current?.name?.[0] || '?'}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-800">{current?.name || 'Select workspace'}</p>
          <p className="text-[11px] text-slate-500">{current?.memberCount} members</p>
        </div>
        <ChevronDown className="h-4 w-4 text-slate-400" />
      </button>
      {open && (
        <div className="absolute inset-x-3 top-full z-50 mt-1 rounded-lg border border-slate-200 bg-surface p-1 shadow-lg">
          {workspaces.map((w) => (
            <button
              key={w._id}
              onClick={() => {
                switchWorkspace(w._id);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-50"
            >
              <span className="flex-1 truncate">{w.name}</span>
              {w._id === workspaceId && <Check className="h-4 w-4 text-brand-600" />}
            </button>
          ))}
          <button
            onClick={() => {
              setCreating(true);
              setOpen(false);
            }}
            className="mt-1 flex w-full items-center gap-2 rounded-md border-t border-slate-100 px-2 py-1.5 text-sm text-brand-600 hover:bg-brand-50"
          >
            <Plus className="h-4 w-4" /> Create workspace
          </button>
        </div>
      )}
      <CreateWorkspaceModal open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function GlobalSearch() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [open, setOpen] = useState(false);
  const debounced = useDebounce(q, 250);
  const navigate = useNavigate();
  const ref = useRef(null);

  useEffect(() => {
    if (debounced.trim().length < 2) return setResults(null);
    api.get('/search', { params: { q: debounced } }).then((r) => setResults(r.data)).catch(() => {});
  }, [debounced]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        ref.current?.querySelector('input')?.focus();
      }
    };
    const onClick = (e) => !ref.current?.contains(e.target) && setOpen(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, []);

  const go = (path) => {
    navigate(path);
    setOpen(false);
    setQ('');
  };
  const empty = results && !results.issues.length && !results.projects.length && !results.requests.length;

  return (
    <div ref={ref} className="relative w-full max-w-md">
      <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => e.key === 'Enter' && q.trim() && go(`/issues?search=${encodeURIComponent(q.trim())}`)}
        placeholder="Search tickets, projects, requests…  ⌘K"
        className="input pl-9"
      />
      {open && results && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-surface p-1 shadow-lg">
          {empty && <p className="px-3 py-4 text-center text-sm text-slate-500">No results for “{q}”</p>}
          {results.issues.length > 0 && <p className="px-2 pt-1 text-[11px] font-semibold uppercase text-slate-400">Tickets</p>}
          {results.issues.map((i) => (
            <button key={i._id} onClick={() => go(`/issues/${i.key}`)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">
              <TypeDot type={i.type} />
              <span className="font-mono text-xs text-slate-500">{i.key}</span>
              <span className="truncate">{i.title}</span>
            </button>
          ))}
          {results.projects.length > 0 && <p className="px-2 pt-2 text-[11px] font-semibold uppercase text-slate-400">Projects</p>}
          {results.projects.map((p) => (
            <button key={p._id} onClick={() => go(`/projects/${p._id}`)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
              <span className="font-mono text-xs text-slate-500">{p.key}</span>
              <span className="truncate">{p.name}</span>
            </button>
          ))}
          {results.requests.length > 0 && <p className="px-2 pt-2 text-[11px] font-semibold uppercase text-slate-400">Requests</p>}
          {results.requests.map((r) => (
            <button key={r._id} onClick={() => go(`/requests/${r._id}`)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">
              <RequestTypeBadge type={r.type} />
              <span className="font-mono text-xs text-slate-500">{r.key}</span>
              <span className="truncate">{r.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function NotificationBell() {
  const { unread, recent, markRead, markAll } = useNotifications();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const ref = useRef(null);
  useEffect(() => {
    const onClick = (e) => !ref.current?.contains(e.target) && setOpen(false);
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100">
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-80 rounded-lg border border-slate-200 bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && (
              <button onClick={markAll} className="text-xs text-brand-600 hover:underline">
                Mark all as read
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {recent.length === 0 && <p className="px-3 py-6 text-center text-sm text-slate-500">You're all caught up</p>}
            {recent.map((n) => (
              <button
                key={n._id}
                onClick={() => {
                  if (!n.read) markRead(n._id);
                  if (n.link) navigate(n.link);
                  setOpen(false);
                }}
                className={cn('flex w-full gap-2 border-b border-slate-50 px-3 py-2.5 text-left hover:bg-slate-50', !n.read && 'bg-brand-50/50')}
              >
                {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />}
                <div className={cn('min-w-0', n.read && 'pl-4')}>
                  <p className="text-sm text-slate-800">{n.title}</p>
                  {n.message && <p className="truncate text-xs text-slate-500">{n.message}</p>}
                  <p className="mt-0.5 text-[11px] text-slate-400">{timeAgo(n.createdAt)}</p>
                </div>
              </button>
            ))}
          </div>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t border-slate-100 py-2 text-center text-xs font-medium text-brand-600 hover:bg-slate-50">
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const role = useRole();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    const onClick = (e) => !ref.current?.contains(e.target) && setOpen(false);
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-lg p-1 hover:bg-slate-100">
        <Avatar user={user} size="md" />
        <div className="hidden text-left md:block">
          <p className="text-sm font-medium leading-tight text-slate-800">{user?.name}</p>
          <p className="text-[11px] leading-tight text-slate-500">{user?.email}</p>
        </div>
        <ChevronDown className="hidden h-4 w-4 text-slate-400 md:block" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-56 rounded-lg border border-slate-200 bg-surface p-1 shadow-lg">
          <div className="border-b border-slate-100 px-3 py-2">
            <p className="text-sm font-medium">{user?.name}</p>
            <div className="mt-1">
              <RoleBadge role={role} />
            </div>
          </div>
          <button onClick={() => { navigate('/settings'); setOpen(false); }} className="flex w-full items-center gap-2 rounded px-3 py-2 text-sm hover:bg-slate-50">
            <Settings className="h-4 w-4" /> Profile & settings
          </button>
          <button
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="flex w-full items-center gap-2 rounded px-3 py-2 text-sm text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}

export default function AppLayout() {
  const token = useAuth((s) => s.token);
  const workspaceId = useAuth((s) => s.workspaceId);
  const refresh = useAuth((s) => s.refresh);
  const role = useRole();
  const { fetch: fetchNotifications, push } = useNotifications();
  const [sidebar, setSidebar] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const location = useLocation();
  const socket = useSocket((s) => s.socket);

  useEffect(() => {
    refresh().catch(() => {});
    preloadPages();
  }, [refresh]);

  // Socket lifecycle
  useEffect(() => {
    if (!token) return;
    connectSocket(token);
    return () => disconnectSocket();
  }, [token]);

  useEffect(() => {
    if (!socket || !workspaceId) return;
    const join = () => socket.emit('workspace:join', workspaceId);
    join();
    socket.on('connect', join);
    const onNotification = (n) => {
      if (String(n.workspace) !== String(workspaceId)) return;
      push(n);
      toast(n.title, { icon: '🔔' });
    };
    socket.on('notification:new', onNotification);
    socket.io.on('reconnect', fetchNotifications);
    fetchNotifications();
    return () => {
      socket.off('connect', join);
      socket.off('notification:new', onNotification);
      socket.io.off('reconnect', fetchNotifications);
    };
  }, [workspaceId, socket, push, fetchNotifications]);

  // Pending approval badge for managers
  useEffect(() => {
    if (!['ADMIN', 'MANAGER'].includes(role)) return;
    const load = () => api.get('/approvals/summary').then((r) => setPendingApprovals(r.data.pending)).catch(() => {});
    load();
    socket?.on('request:changed', load);
    return () => socket?.off('request:changed', load);
  }, [role, workspaceId, location.pathname, socket]);

  return (
    <div className="flex h-full">
      <Sidebar open={sidebar} onClose={() => setSidebar(false)} pendingApprovals={pendingApprovals} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-surface px-4">
          <button className="rounded p-1.5 hover:bg-slate-100 lg:hidden" onClick={() => setSidebar(true)}>
            <Menu className="h-5 w-5" />
          </button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 md:p-6" key={workspaceId}>
          {/* Keeps the sidebar/header on screen while a page chunk loads. */}
          <Suspense fallback={<Spinner />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
