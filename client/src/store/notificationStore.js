import { create } from 'zustand';
import { api } from '../lib/api';

export const useNotifications = create((set) => ({
  unread: 0,
  recent: [],
  fetch: async () => {
    try {
      const { data } = await api.get('/notifications', { params: { limit: 8 } });
      set({ unread: data.unread, recent: data.items });
    } catch {
      /* ignore */
    }
  },
  push: (n) => set((s) => ({ unread: s.unread + 1, recent: [n, ...s.recent].slice(0, 8) })),
  markRead: async (id) => {
    await api.patch(`/notifications/${id}/read`);
    set((s) => ({ unread: Math.max(0, s.unread - (s.recent.find((n) => n._id === id && !n.read) ? 1 : 0)), recent: s.recent.map((n) => (n._id === id ? { ...n, read: true } : n)) }));
  },
  markAll: async () => {
    await api.post('/notifications/read-all');
    set((s) => ({ unread: 0, recent: s.recent.map((n) => ({ ...n, read: true })) }));
  },
  reset: () => set({ unread: 0, recent: [] }),
}));
