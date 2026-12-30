import { lazy } from 'react';

/** Route-level code splitting. Loaders are kept so chunks can be preloaded while idle. */
export const loaders = {
  Overview: () => import('./Overview'),
  Projects: () => import('./Projects'),
  ProjectDetail: () => import('./ProjectDetail'),
  Issues: () => import('./Issues'),
  IssueDetail: () => import('./IssueDetail'),
  Board: () => import('./Board'),
  Sprints: () => import('./Sprints'),
  Requests: () => import('./Requests'),
  RequestDetail: () => import('./RequestDetail'),
  Approvals: () => import('./Approvals'),
  Deployments: () => import('./Deployments'),
  Notifications: () => import('./Notifications'),
  ActivityLogs: () => import('./ActivityLogs'),
  Members: () => import('./Members'),
  Analytics: () => import('./Analytics'),
  Settings: () => import('./Settings'),
};

export const pages = Object.fromEntries(Object.entries(loaders).map(([name, load]) => [name, lazy(load)]));

let preloaded = false;
/** Fetch every page chunk in the background once the browser is idle, so navigation is instant. */
export function preloadPages() {
  if (preloaded) return;
  preloaded = true;
  if (navigator.connection?.saveData) return;
  const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 1500));
  const queue = Object.values(loaders);
  const next = () => {
    const load = queue.shift();
    if (load) load().catch(() => {}).finally(() => idle(next));
  };
  idle(next);
}
