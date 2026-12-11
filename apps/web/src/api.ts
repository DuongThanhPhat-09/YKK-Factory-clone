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
