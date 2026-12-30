import Notification from '../models/Notification.js';
import Workspace from '../models/Workspace.js';
import { emitToUser } from '../socket.js';

/** Create in-app notifications and push them in real time. The actor is never notified of their own action. */
export async function notify({ users, workspace, type, title, message, link, actor }) {
  const ids = [...new Set((users || []).filter(Boolean).map((u) => String(u._id ?? u)))].filter(
    (id) => !actor || id !== String(actor._id ?? actor)
  );
  if (!ids.length) return;
  try {
    const docs = await Notification.insertMany(
      ids.map((user) => ({ user, workspace, type, title, message, link, actor: actor?._id ?? actor }))
    );
    for (const d of docs) emitToUser(d.user, 'notification:new', d.toObject());
  } catch (err) {
    console.error('[notify] failed', err.message);
  }
}

export async function membersWithRoles(workspaceId, roles) {
  const ws = await Workspace.findById(workspaceId).select('members').lean();
  return (ws?.members || []).filter((m) => m.status === 'ACTIVE' && roles.includes(m.role)).map((m) => m.user);
}
