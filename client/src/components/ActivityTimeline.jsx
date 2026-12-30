import { Avatar } from './ui';
import { fmtDateTime, timeAgo } from '../lib/utils';

export default function ActivityTimeline({ items = [], showEntity = false }) {
  if (!items.length) return <p className="text-sm text-slate-400">No activity yet.</p>;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {items.map((a) => (
        <li key={a._id} className="relative">
          <span className="absolute -left-[27px] top-0.5">
            <Avatar user={a.actor} size="xs" />
          </span>
          <p className="text-sm text-slate-700">
            {showEntity && a.entityKey && <span className="mr-1.5 font-mono text-xs text-slate-500">{a.entityKey}</span>}
            {a.message}
          </p>
          <p className="text-[11px] text-slate-400" title={fmtDateTime(a.createdAt)}>
            {fmtDateTime(a.createdAt)} · {timeAgo(a.createdAt)}
          </p>
        </li>
      ))}
    </ol>
  );
}
