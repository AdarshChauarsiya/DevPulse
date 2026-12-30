import ActivityLog from '../models/ActivityLog.js';
import { emitToWorkspace } from '../socket.js';

export async function logActivity({ workspace, actor, entityType, entityId, entityKey, action, message, meta }) {
  try {
    const log = await ActivityLog.create({ workspace, actor, entityType, entityId, entityKey, action, message, meta });
    emitToWorkspace(workspace, 'activity:new', { entityType, entityId: String(entityId || '') });
    return log;
  } catch (err) {
    console.error('[activity] failed to log', err.message);
  }
}
