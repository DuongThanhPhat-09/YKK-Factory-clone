import type { ServerMessage } from '@twin/shared';
import { create } from 'zustand';
import { receive, useLive } from '../store/live';
import type { Order } from './runner';

interface Link {
  /** Why the simulation does not run, if it does not. */
  error: string | null;
}
export const useLink = create<Link>(() => ({ error: null }));

let worker: Worker | null = null;

export const order = (o: Order): void => worker?.postMessage(o);

/** Starts the simulation in this browser. Returns a function that ends it. */
export function startSimulation(): () => void {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'factory' });
  worker = w;
  useLive.setState({ source: 'browser' });
  useLink.setState({ error: null });
  w.onmessage = (e: MessageEvent<ServerMessage>) => {
    if (worker === w) receive(e.data);
  };
  w.onerror = (e) => {
    useLink.setState({ error: e.message || 'The simulation could not start' });
    useLive.setState((s) => ({ connection: s.live ? 'lost' : 'connecting' }));
  };
  const seen = () => order({ action: document.hidden ? 'sleep' : 'wake' });
  document.addEventListener('visibilitychange', seen);
  seen();
  return () => {
    document.removeEventListener('visibilitychange', seen);
    w.terminate();
    if (worker === w) worker = null;
    useLive.setState({ live: null, connection: 'connecting' });
  };
}
