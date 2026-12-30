import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { config } from './config.js';
import Workspace from './models/Workspace.js';

let io = null;

export function initSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: config.clientUrls, credentials: true } });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const payload = jwt.verify(token, config.jwtSecret);
      socket.userId = payload.id;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.userId}`);

    socket.on('workspace:join', async (workspaceId) => {
      if (!mongoose.isValidObjectId(workspaceId)) return;
      const ws = await Workspace.findOne({
        _id: workspaceId,
        members: { $elemMatch: { user: socket.userId, status: 'ACTIVE' } },
      }).select('_id');
      if (!ws) return;
      for (const room of socket.rooms) if (room.startsWith('ws:')) socket.leave(room);
      socket.join(`ws:${workspaceId}`);
    });
  });

  return io;
}

export const emitToUser = (userId, event, data) => io?.to(`user:${String(userId)}`).emit(event, data);
export const emitToWorkspace = (workspaceId, event, data) => io?.to(`ws:${String(workspaceId)}`).emit(event, data);
