import { io } from 'socket.io-client';
import { create } from 'zustand';
import { API_URL } from './api';

/** Reactive holder so components that mount before the socket exists re-subscribe once it is created. */
export const useSocket = create(() => ({ socket: null }));

export function connectSocket(token) {
  useSocket.getState().socket?.disconnect();
  const socket = io(API_URL || undefined, { auth: { token }, transports: ['websocket', 'polling'], reconnection: true });
  useSocket.setState({ socket });
  return socket;
}

export const getSocket = () => useSocket.getState().socket;

export function disconnectSocket() {
  useSocket.getState().socket?.disconnect();
  useSocket.setState({ socket: null });
}
