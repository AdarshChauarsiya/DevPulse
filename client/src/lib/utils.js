import { clsx } from 'clsx';
import { format, formatDistanceToNow, isPast, isToday } from 'date-fns';

export const cn = (...args) => clsx(...args);

export const fmtDate = (d, pattern = 'dd MMM yyyy') => (d ? format(new Date(d), pattern) : '—');
export const fmtDateTime = (d) => (d ? format(new Date(d), 'dd MMM yyyy, hh:mm a') : '—');
export const timeAgo = (d) => (d ? formatDistanceToNow(new Date(d), { addSuffix: true }) : '');
export const toInputDate = (d) => (d ? format(new Date(d), 'yyyy-MM-dd') : '');
export const isOverdue = (d, status) => !!d && status !== 'DONE' && isPast(new Date(d)) && !isToday(new Date(d));

export const initials = (name = '') =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

export const humanize = (s = '') => s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const fileSize = (bytes = 0) =>
  bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : bytes > 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`;

/** Removes empty values so they are not sent as query params. */
export const cleanParams = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v != null && v !== false));
