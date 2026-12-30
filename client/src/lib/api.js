import axios from 'axios';

export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export const api = axios.create({ baseURL: `${API_URL}/api` });

let getAuth = () => ({});
export const bindAuth = (fn) => (getAuth = fn);

api.interceptors.request.use((config) => {
  const { token, workspaceId } = getAuth();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (workspaceId) config.headers['x-workspace-id'] = workspaceId;
  return config;
});

let onUnauthorized = () => {};
export const bindUnauthorized = (fn) => (onUnauthorized = fn);

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config.url.startsWith('/auth/login')) onUnauthorized();
    return Promise.reject(err);
  }
);

export const errMsg = (err, fallback = 'Something went wrong') => err?.response?.data?.message || err?.message || fallback;

/** Builds an absolute URL for files served by the API (avatars, attachments). */
export const fileUrl = (url) => (!url ? '' : /^https?:/.test(url) ? url : `${API_URL}${url}`);
