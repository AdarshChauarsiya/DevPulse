import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errMsg } from './api';
import { useSocket } from './socket';
import { useAuth } from '../store/authStore';

// ---------------------------------------------------------------------------
// Response cache (stale-while-revalidate) + in-flight request de-duplication.
// Revisiting a page renders the last response instantly and refreshes it in the
// background; several components asking for the same URL share one request.
// ---------------------------------------------------------------------------
const MAX_ENTRIES = 150;
const cache = new Map(); // key -> data
const inflight = new Map(); // key -> Promise<data>

function remember(key, data) {
  cache.delete(key);
  cache.set(key, data);
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
}

function request(key, url, params, fresh) {
  // `fresh` skips a shared in-flight request: it may have started before a mutation.
  if (!fresh && inflight.has(key)) return inflight.get(key);
  const p = api
    .get(url, { params })
    .then((res) => {
      remember(key, res.data);
      return res.data;
    })
    .finally(() => inflight.get(key) === p && inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function clearFetchCache() {
  cache.clear();
  inflight.clear();
}

// Never show one account's cached data to another.
useAuth.subscribe((s, prev) => {
  if (s.token !== prev.token) clearFetchCache();
});

const SILENT_COALESCE_MS = 150;

/**
 * Small data-fetching hook: GET `url` with `params`, refetch on change.
 * `reload(true)` is a silent background refresh; bursts of them (e.g. many socket
 * events at once) are coalesced into a single request.
 */
export function useFetch(url, params, { enabled = true, initial = null } = {}) {
  const workspaceId = useAuth((s) => s.workspaceId);
  const key = JSON.stringify(params ?? {});
  const cacheKey = `${workspaceId}|${url}|${key}`;
  const cached = enabled && url ? cache.get(cacheKey) : undefined;

  const [data, setDataState] = useState(cached ?? initial);
  const [loading, setLoading] = useState(enabled && !!url && cached === undefined);
  const [error, setError] = useState(null);
  const reqId = useRef(0);
  const timer = useRef(null);
  const keyRef = useRef(cacheKey);
  keyRef.current = cacheKey;

  // When the key changes, show cached data for the new key immediately (if any).
  const [shownKey, setShownKey] = useState(cacheKey);
  if (shownKey !== cacheKey) {
    setShownKey(cacheKey);
    if (cached !== undefined) {
      setDataState(cached);
      setLoading(false);
    }
  }

  const fetchNow = useCallback(
    async (silent, fresh = false) => {
      if (!enabled || !url) return;
      const id = ++reqId.current;
      if (!silent && !cache.has(cacheKey)) setLoading(true);
      try {
        const result = await request(cacheKey, url, JSON.parse(key), fresh);
        if (id === reqId.current) {
          setDataState(result);
          setError(null);
        }
      } catch (e) {
        if (id === reqId.current) setError(errMsg(e));
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cacheKey, enabled]
  );

  const reload = useCallback(
    (silent = false) => {
      clearTimeout(timer.current);
      if (!silent) return fetchNow(false, true);
      timer.current = setTimeout(() => fetchNow(true, true), SILENT_COALESCE_MS);
    },
    [fetchNow]
  );

  useEffect(() => {
    fetchNow(false);
    return () => clearTimeout(timer.current);
  }, [fetchNow]);

  // Optimistic local updates also refresh the cache so revisits stay consistent.
  const setData = useCallback((next) => {
    setDataState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      remember(keyRef.current, value);
      return value;
    });
  }, []);

  return { data, setData, loading, error, reload };
}

/** Subscribe to socket events; handler is kept fresh without re-subscribing. */
export function useSocketEvent(events, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  const names = [].concat(events).join(',');
  const socket = useSocket((s) => s.socket);
  useEffect(() => {
    if (!socket) return;
    const list = names.split(',');
    const fn = (payload) => ref.current(payload);
    list.forEach((e) => socket.on(e, fn));
    // Refetch after reconnect so missed events are recovered.
    const onReconnect = () => ref.current({ reconnect: true });
    socket.io.on('reconnect', onReconnect);
    return () => {
      list.forEach((e) => socket.off(e, fn));
      socket.io.off('reconnect', onReconnect);
    };
  }, [names, socket]);
}

export function useDebounce(value, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export function useMembers() {
  const { data } = useFetch('/workspaces/current/members', { active: 'true' }, { initial: { members: [] } });
  return (data?.members || []).map((m) => ({ ...m.user, role: m.role }));
}
