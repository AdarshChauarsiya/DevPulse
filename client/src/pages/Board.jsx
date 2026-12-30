import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors, closestCorners, useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Plus, Search, CalendarDays, Columns3 } from 'lucide-react';
import { useFetch, useSocketEvent, useDebounce, useMembers } from '../lib/hooks';
import { useAuth } from '../store/authStore';
import { api, errMsg } from '../lib/api';
import { PageHeader, Button, Spinner, Select, Avatar, EmptyState } from '../components/ui';
import { PriorityBadge, TypeDot } from '../components/badges';
import IssueFormModal from '../components/IssueFormModal';
import { STATUSES, STATUS_ORDER, PRIORITIES, ISSUE_TYPES } from '../lib/constants';
import { cn, fmtDate, isOverdue } from '../lib/utils';

const PRIORITY_BORDER = { LOW: 'border-l-slate-300', MEDIUM: 'border-l-yellow-400', HIGH: 'border-l-orange-500', CRITICAL: 'border-l-red-600' };

// Memoised: during a drag only the moved card's props change, so the rest skip re-rendering.
const Card = memo(function Card({ issue, overlay }) {
  return (
    <div className={cn('rounded-lg border border-l-4 border-slate-200 bg-surface p-3 shadow-sm', PRIORITY_BORDER[issue.priority], overlay && 'rotate-2 shadow-lg')}>
      <Link to={`/issues/${issue.key}`} onPointerDown={(e) => e.stopPropagation()} className="line-clamp-2 text-sm font-medium text-slate-800 hover:text-brand-700">{issue.title}</Link>
      {issue.labels?.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">{issue.labels.slice(0, 3).map((l) => <span key={l} className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-600">{l}</span>)}</div>
      )}
      <div className="mt-2.5 flex items-center gap-2">
        <TypeDot type={issue.type} />
        <span className="font-mono text-[11px] text-slate-500">{issue.key}</span>
        <PriorityBadge priority={issue.priority} compact />
        {issue.storyPoints != null && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-medium text-slate-600">{issue.storyPoints}</span>}
        {issue.dueDate && (
          <span className={cn('flex items-center gap-0.5 text-[11px]', isOverdue(issue.dueDate, issue.status) ? 'font-medium text-red-600' : 'text-slate-400')}>
            <CalendarDays className="h-3 w-3" />{fmtDate(issue.dueDate, 'dd MMM')}
          </span>
        )}
        <Avatar user={issue.assignee} size="sm" className="ml-auto" />
      </div>
    </div>
  );
});

function SortableCard({ issue }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: issue._id, data: { status: issue.status } });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn('cursor-grab touch-none active:cursor-grabbing', isDragging && 'opacity-40')} {...attributes} {...listeners}>
      <Card issue={issue} />
    </div>
  );
}

const Column = memo(function Column({ status, issues, onAdd }) {
  const { setNodeRef, isOver } = useDroppable({ id: status, data: { status } });
  const points = useMemo(() => issues.reduce((s, i) => s + (i.storyPoints || 0), 0), [issues]);
  const ids = useMemo(() => issues.map((i) => i._id), [issues]);
  return (
    <div className="flex w-72 shrink-0 flex-col rounded-xl bg-slate-100/80">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <span className={cn('h-2 w-2 rounded-full', STATUSES[status].accent)} />
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">{STATUSES[status].label}</span>
        <span className="rounded-full bg-surface px-1.5 text-xs text-slate-500">{issues.length}</span>
        {points > 0 && <span className="text-[11px] text-slate-400">{points} pts</span>}
        <button onClick={() => onAdd(status)} className="ml-auto rounded p-0.5 text-slate-400 hover:bg-surface hover:text-slate-600"><Plus className="h-4 w-4" /></button>
      </div>
      <SortableContext id={status} items={ids} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className={cn('flex min-h-[200px] flex-1 flex-col gap-2 overflow-y-auto rounded-b-xl p-2 transition', isOver && 'bg-brand-50')}>
          {issues.map((i) => <SortableCard key={i._id} issue={i} />)}
          {issues.length === 0 && <p className="py-6 text-center text-xs text-slate-400">Drop tickets here</p>}
        </div>
      </SortableContext>
    </div>
  );
});

export default function Board() {
  const [params, setParams] = useSearchParams();
  const me = useAuth((s) => s.user);
  const members = useMembers();
  const { data: projData } = useFetch('/projects');
  const projects = projData?.projects || [];
  const projectId = params.get('project') || projects[0]?._id || '';
  const { data: sprintData } = useFetch('/sprints', { project: projectId }, { enabled: !!projectId });
  const sprints = (sprintData?.sprints || []).filter((s) => s.status !== 'COMPLETED');
  const activeSprint = sprints.find((s) => s.status === 'ACTIVE');
  const sprintParam = params.get('sprint') ?? (activeSprint ? activeSprint._id : 'all');

  const [assignee, setAssignee] = useState('');
  const [priority, setPriority] = useState('');
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 200);
  const [creating, setCreating] = useState(null);
  const [activeId, setActiveId] = useState(null);

  const query = useMemo(() => {
    const q = { project: projectId, limit: 500, sort: 'board' };
    if (sprintParam === 'backlog') q.backlog = 'true';
    else if (sprintParam !== 'all') q.sprint = sprintParam;
    return q;
  }, [projectId, sprintParam]);
  const { data, loading, reload } = useFetch('/issues', query, { enabled: !!projectId });
  const [items, setItems] = useState([]);
  useEffect(() => setItems((data?.items || []).filter((i) => i.type !== 'EPIC')), [data]);

  // Real-time: refetch when someone else changes a ticket in this project.
  useSocketEvent('issue:changed', (p) => {
    if (p.reconnect || (p.project === projectId && p.by !== me?._id) || p.kind === 'bulk') reload(true);
  });

  const filtered = useMemo(() => {
    const rx = debounced ? new RegExp(debounced.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
    return items.filter(
      (i) =>
        (!assignee || (assignee === 'unassigned' ? !i.assignee : i.assignee?._id === assignee)) &&
        (!priority || i.priority === priority) &&
        (!type || i.type === type) &&
        (!rx || rx.test(i.title) || rx.test(i.key))
    );
  }, [items, assignee, priority, type, debounced]);

  // Reuse a column's previous array when its cards are unchanged, so memoised columns skip re-rendering.
  const prevColumns = useRef({});
  const columns = useMemo(() => {
    const next = {};
    for (const s of STATUS_ORDER) {
      const col = filtered.filter((i) => i.status === s).sort((a, b) => a.order - b.order);
      const prev = prevColumns.current[s];
      next[s] = prev && prev.length === col.length && prev.every((x, i) => x === col[i]) ? prev : col;
    }
    prevColumns.current = next;
    return next;
  }, [filtered]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const findStatus = (id) => (STATUS_ORDER.includes(id) ? id : items.find((i) => i._id === id)?.status);

  const onDragOver = ({ active, over }) => {
    if (!over) return;
    const from = findStatus(active.id);
    const to = findStatus(over.id);
    if (!from || !to || from === to) return;
    // Move into the new column optimistically while dragging.
    setItems((prev) => prev.map((i) => (i._id === active.id ? { ...i, status: to } : i)));
  };

  const onDragEnd = async ({ active, over }) => {
    setActiveId(null);
    if (!over) return;
    const original = data.items.find((i) => i._id === active.id);
    const status = findStatus(over.id) || findStatus(active.id);
    // `columns` already contains the dragged card in its new column (moved during onDragOver).
    const col = columns[status] || [];
    const oldIndex = col.findIndex((i) => i._id === active.id);
    const newIndex = STATUS_ORDER.includes(over.id) ? col.length - 1 : col.findIndex((i) => i._id === over.id);
    const reordered = oldIndex >= 0 && newIndex >= 0 ? arrayMove(col, oldIndex, newIndex) : col;
    const idx = reordered.findIndex((i) => i._id === active.id);
    const before = reordered[idx - 1]?.order;
    const after = reordered[idx + 1]?.order;
    const order = before != null && after != null ? (before + after) / 2 : before != null ? before + 1000 : after != null ? after - 1000 : 1000;

    if (original && original.status === status && original.order === order) return;
    const snapshot = items;
    setItems((prev) => prev.map((i) => (i._id === active.id ? { ...i, status, order } : i)));
    try {
      await api.patch(`/issues/${active.id}`, { status, order });
      if (original?.status !== status) toast.success(`${original?.key} → ${STATUSES[status].label}`);
      reload(true);
    } catch (err) {
      setItems(snapshot);
      toast.error(errMsg(err));
    }
  };

  const setParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k === 'project') next.delete('sprint');
    setParams(next, { replace: true });
  };

  if (projData && !projects.length) return <EmptyState icon={Columns3} title="No projects" description="Create a project first to use the board." />;
  const activeIssue = items.find((i) => i._id === activeId);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Kanban Board" subtitle="Drag tickets across columns to update their status. Changes sync in real time."
        actions={<Button icon={Plus} onClick={() => setCreating('TODO')}>Create ticket</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Select className="w-52" value={projectId} onChange={(e) => setParam('project', e.target.value)} options={projects.map((p) => ({ value: p._id, label: `${p.key} – ${p.name}` }))} />
        <Select className="w-44" value={sprintParam} onChange={(e) => setParam('sprint', e.target.value)}
          options={[{ value: 'all', label: 'All tickets' }, { value: 'backlog', label: 'Backlog only' }, ...sprints.map((s) => ({ value: s._id, label: `${s.name}${s.status === 'ACTIVE' ? ' (active)' : ''}` }))]} />
        <div className="relative w-52">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="input pl-9" placeholder="Search board" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select className="w-40" value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="All assignees"
          options={[{ value: 'unassigned', label: 'Unassigned' }, ...members.map((m) => ({ value: m._id, label: m.name }))]} />
        <Select className="w-36" value={priority} onChange={(e) => setPriority(e.target.value)} placeholder="All priorities" options={PRIORITIES} />
        <Select className="w-32" value={type} onChange={(e) => setType(e.target.value)} placeholder="All types" options={Object.fromEntries(Object.entries(ISSUE_TYPES).filter(([k]) => k !== 'EPIC'))} />
        <div className="ml-auto flex -space-x-1.5">
          {members.slice(0, 8).map((m) => (
            <button key={m._id} onClick={() => setAssignee(assignee === m._id ? '' : m._id)} className={cn('rounded-full ring-2', assignee === m._id ? 'z-10 ring-brand-500' : 'ring-surface')}>
              <Avatar user={m} size="md" />
            </button>
          ))}
        </div>
      </div>
      {loading && !data ? (
        <Spinner />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={({ active }) => setActiveId(active.id)} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setActiveId(null); setItems(data.items.filter((i) => i.type !== 'EPIC')); }}>
          <div className="flex flex-1 gap-3 overflow-x-auto pb-4">
            {STATUS_ORDER.map((s) => <Column key={s} status={s} issues={columns[s]} onAdd={setCreating} />)}
          </div>
          <DragOverlay>{activeIssue && <Card issue={activeIssue} overlay />}</DragOverlay>
        </DndContext>
      )}
      <IssueFormModal open={!!creating} onClose={() => setCreating(null)} onSaved={() => reload(true)}
        defaults={{ project: projectId, status: creating || 'TODO', sprint: !['all', 'backlog'].includes(sprintParam) ? sprintParam : '' }} />
    </div>
  );
}
