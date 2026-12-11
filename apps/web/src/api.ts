import { useCallback, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init?.method ?? 'GET',
      ...(init?.body !== undefined
        ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) }
        : {}),
    });
  } catch {
    throw new ApiError('The simulation server is not reachable', 0, null);
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String(body.error)
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, body);
  }
  return body as T;
}

export interface Toast {
  id: number;
  kind: 'info' | 'ok' | 'warn' | 'critical';
  title: string;
  text?: string;
  action?: { label: string; run: () => void };
}

let nextToast = 1;
export const useToasts = create<{
  list: Toast[];
  push: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
}>((set, get) => ({
  list: [],
  push: (t) => {
    const id = nextToast++;
    set((s) => ({ list: [...s.list, { ...t, id }].slice(-3) }));
    setTimeout(() => get().dismiss(id), t.kind === 'critical' ? 9000 : 4500);
  },
  dismiss: (id) => set((s) => ({ list: s.list.filter((x) => x.id !== id) })),
}));

/** Runs a command and reports failure as a toast. Resolves to false if it failed. */
export async function command(run: () => Promise<unknown>, success?: string): Promise<boolean> {
  try {
    await run();
    if (success) useToasts.getState().push({ kind: 'ok', title: success });
    return true;
  } catch (e) {
    useToasts
      .getState()
      .push({ kind: 'warn', title: 'Action failed', text: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

/** Fetches a resource now and on an interval. Keeps the last good data if a refresh fails. */
export function useResource<T>(path: string | null, refreshMs = 0) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({
    path: null,
    data: null,
    error: null,
  });
  const latest = useRef(path);
  latest.current = path;

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api<T>(path);
      if (latest.current === path) setState({ path, data, error: null });
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      if (latest.current === path) setState((s) => ({ path, data: s.path === path ? s.data : null, error }));
    }
  }, [path]);

  useEffect(() => {
    void reload();
    if (!refreshMs) return;
    const timer = setInterval(() => void reload(), refreshMs);
    return () => clearInterval(timer);
  }, [reload, refreshMs]);

  return {
    data: state.path === path ? state.data : null,
    error: state.path === path ? state.error : null,
    reload,
  };
}
