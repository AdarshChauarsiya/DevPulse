import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api, bindAuth, bindUnauthorized } from '../lib/api';

export const useAuth = create(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      workspaces: [],
      workspaceId: null,

      role: () => get().workspaces.find((w) => w._id === get().workspaceId)?.role,
      workspace: () => get().workspaces.find((w) => w._id === get().workspaceId),

      setSession: ({ token, user, workspaces }) => {
        const current = get().workspaceId;
        const keep = workspaces.find((w) => w._id === current);
        set({ token: token ?? get().token, user, workspaces, workspaceId: keep ? current : workspaces[0]?._id ?? null });
      },
      setUser: (user) => set({ user }),
      setWorkspaces: (workspaces, selectId) =>
        set((s) => ({ workspaces, workspaceId: selectId || (workspaces.some((w) => w._id === s.workspaceId) ? s.workspaceId : workspaces[0]?._id ?? null) })),
      switchWorkspace: (id) => set({ workspaceId: id }),

      login: async (email, password) => {
        const { data } = await api.post('/auth/login', { email, password });
        get().setSession(data);
        return data;
      },
      register: async (payload) => {
        const { data } = await api.post('/auth/register', payload);
        get().setSession(data);
        return data;
      },
      refresh: async () => {
        const { data } = await api.get('/auth/me');
        get().setSession(data);
      },
      logout: () => {
        api.post('/auth/logout').catch(() => {});
        set({ token: null, user: null, workspaces: [], workspaceId: null });
      },
    }),
    { name: 'teamflow-auth', partialize: (s) => ({ token: s.token, user: s.user, workspaces: s.workspaces, workspaceId: s.workspaceId }) }
  )
);

bindAuth(() => ({ token: useAuth.getState().token, workspaceId: useAuth.getState().workspaceId }));
bindUnauthorized(() => {
  if (useAuth.getState().token) useAuth.setState({ token: null, user: null, workspaces: [], workspaceId: null });
});

export const useRole = () => useAuth((s) => s.workspaces.find((w) => w._id === s.workspaceId)?.role);
export const useIsManager = () => ['ADMIN', 'MANAGER'].includes(useRole());
