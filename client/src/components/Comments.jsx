import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Pencil, Trash2 } from 'lucide-react';
import { api, errMsg } from '../lib/api';
import { useFetch, useMembers, useSocketEvent } from '../lib/hooks';
import { useAuth } from '../store/authStore';
import { Avatar, Button } from './ui';
import { timeAgo } from '../lib/utils';

function renderBody(body) {
  return body.split(/(@[A-Z][a-z]+(?: [A-Z][a-z]+)?)/g).map((part, i) =>
    part.startsWith('@') ? (
      <span key={i} className="rounded bg-brand-50 px-1 font-medium text-brand-700">{part}</span>
    ) : (
      part
    )
  );
}

function MentionInput({ value, onChange, onMention, members, placeholder, onSubmit }) {
  const [query, setQuery] = useState(null);
  const ref = useRef(null);
  const handle = (e) => {
    const v = e.target.value;
    onChange(v);
    const caret = e.target.selectionStart;
    const match = v.slice(0, caret).match(/@([\w]*)$/);
    setQuery(match ? match[1].toLowerCase() : null);
  };
  const pick = (m) => {
    const el = ref.current;
    const caret = el.selectionStart;
    const before = value.slice(0, caret).replace(/@[\w]*$/, `@${m.name} `);
    onChange(before + value.slice(caret));
    onMention(m._id);
    setQuery(null);
    setTimeout(() => el.focus(), 0);
  };
  const matches = query === null ? [] : members.filter((m) => m.name.toLowerCase().includes(query)).slice(0, 6);
  return (
    <div className="relative">
      <textarea
        ref={ref}
        rows={3}
        className="input"
        value={value}
        onChange={handle}
        placeholder={placeholder}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onSubmit?.();
          if (e.key === 'Escape') setQuery(null);
        }}
      />
      {matches.length > 0 && (
        <div className="absolute left-0 top-full z-20 mt-1 w-64 rounded-lg border border-slate-200 bg-surface p-1 shadow-lg">
          {matches.map((m) => (
            <button type="button" key={m._id} onClick={() => pick(m)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50">
              <Avatar user={m} size="sm" /> {m.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Comments({ entityType, entityId }) {
  const me = useAuth((s) => s.user);
  const role = useAuth((s) => s.workspaces.find((w) => w._id === s.workspaceId)?.role);
  const members = useMembers();
  const { data, reload } = useFetch('/comments', { entityType, entityId }, { enabled: !!entityId, initial: { comments: [] } });
  const [body, setBody] = useState('');
  const [mentions, setMentions] = useState([]);
  const [posting, setPosting] = useState(false);
  const [editing, setEditing] = useState(null);

  useSocketEvent('comment:changed', (p) => (p.reconnect || p.entityId === entityId) && reload(true));

  const post = async () => {
    if (!body.trim()) return;
    setPosting(true);
    try {
      const names = new Set([...body.matchAll(/@([A-Z][a-z]+(?: [A-Z][a-z]+)?)/g)].map((m) => m[1]));
      const ids = mentions.filter((id) => names.has(members.find((m) => m._id === id)?.name));
      await api.post('/comments', { entityType, entityId, body, mentions: ids });
      setBody('');
      setMentions([]);
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setPosting(false);
    }
  };

  const save = async () => {
    try {
      await api.patch(`/comments/${editing.id}`, { body: editing.body });
      setEditing(null);
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  const remove = async (id) => {
    if (!confirm('Delete this comment?')) return;
    try {
      await api.delete(`/comments/${id}`);
      reload(true);
    } catch (err) {
      toast.error(errMsg(err));
    }
  };

  return (
    <div>
      <div className="space-y-4">
        {data.comments.length === 0 && <p className="text-sm text-slate-400">No comments yet. Start the discussion.</p>}
        {data.comments.map((c) => (
          <div key={c._id} className="group flex gap-3">
            <Avatar user={c.author} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm">
                <span className="font-medium text-slate-800">{c.author?.name}</span>
                <span className="text-xs text-slate-400">{timeAgo(c.createdAt)}</span>
                {c.edited && <span className="text-xs text-slate-400">(edited)</span>}
                <div className="ml-auto hidden gap-1 group-hover:flex">
                  {c.author?._id === me?._id && (
                    <button onClick={() => setEditing({ id: c._id, body: c.body })} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {(c.author?._id === me?._id || role === 'ADMIN') && (
                    <button onClick={() => remove(c._id)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {editing?.id === c._id ? (
                <div className="mt-1 space-y-2">
                  <textarea className="input" rows={3} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={save}>Save</Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
                  </div>
                </div>
              ) : (
                <p className="prose-text mt-0.5">{renderBody(c.body)}</p>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-5 flex gap-3">
        <Avatar user={me} size="md" />
        <div className="flex-1 space-y-2">
          <MentionInput
            value={body}
            onChange={setBody}
            onMention={(id) => setMentions((m) => [...new Set([...m, id])])}
            members={members}
            placeholder="Add a comment… use @ to mention a teammate (⌘+Enter to send)"
            onSubmit={post}
          />
          <Button size="sm" onClick={post} loading={posting} disabled={!body.trim()}>Comment</Button>
        </div>
      </div>
    </div>
  );
}
