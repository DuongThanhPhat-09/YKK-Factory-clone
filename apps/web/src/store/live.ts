import {
  type AlarmDto,
  type LiveState,
  MACHINES,
  type MachinePlacement,
  type MachineStatus,
  type ServerMessage,
  type TrendPoint,
} from '@twin/shared';
import { create } from 'zustand';
import { api, useToasts } from '../api';
import { useUi } from './ui';

export type Placements = Record<string, MachinePlacement>;

interface LiveStore {
  live: LiveState | null;
  trend: TrendPoint[];
  connection: 'connecting' | 'open' | 'lost';
  /** Where the simulation runs: in this browser, or on the optional server. */
  source: 'browser' | 'server';
  placements: Placements;
  setPlacements: (rows: MachinePlacement[]) => void;
}

const defaults: Placements = Object.fromEntries(
  MACHINES.map((m) => [m.id, { machineId: m.id, x: m.x, z: m.z, rotation: m.rotation }]),
);

export const useLive = create<LiveStore>((set) => ({
  live: null,
  trend: [],
  connection: 'connecting',
  source: 'browser',
  placements: defaults,
  setPlacements: (rows) =>
    set({ placements: { ...defaults, ...Object.fromEntries(rows.map((r) => [r.machineId, r])) } }),
}));

/** Non-reactive status lookup for animation loops. */
export const statusOf = (id: string): MachineStatus =>
  useLive.getState().live?.machines[id]?.status ?? 'OFFLINE';
/** Whether the machine is working on a production job. */
export const processing = (id: string): boolean =>
  useLive.getState().live?.flow.machines[id]?.state === 'PROCESSING';
/** False while paused or disconnected: every 3D animation stops. */
export const simRunning = (): boolean => {
  const s = useLive.getState();
  return s.connection === 'open' && (s.live?.running ?? false);
};
export const simSpeed = (): number => useLive.getState().live?.speed ?? 1;

const POINTS = 180;
let known: Set<string> | null = null;

function announce(alarms: AlarmDto[]): void {
  if (known) {
    for (const a of alarms) {
      if (known.has(a.id) || a.severity !== 'CRITICAL') continue;
      useToasts.getState().push({
        kind: 'critical',
        title: a.description,
        ...(a.machineId
          ? { action: { label: 'Locate', run: () => useUi.getState().selectMachine(a.machineId!) } }
          : {}),
      });
    }
  }
  known = new Set(alarms.map((a) => a.id));
}

/** Whole states taken in so far: one more after each start, or start again, of the simulation. */
export const snapshots = { n: 0 };

/** Takes in a message of the simulation, wherever it runs. */
export function receive(message: ServerMessage): void {
  const { data } = message;
  if (message.type === 'snapshot') {
    known = null;
    snapshots.n++;
  }
  announce(data.alarms);
  useLive.setState((s) => {
    let trend = s.trend;
    if (message.type === 'snapshot') trend = data.trend;
    else {
      const last = trend.at(-1)?.t ?? -1;
      const fresh = data.trend.filter((p) => p.t > last);
      if (fresh.length > 0) trend = [...trend, ...fresh].slice(-POINTS);
    }
    return { live: data, trend, connection: 'open' };
  });
}

/** Opens the live feed of the server and keeps it open, backing off up to 5 seconds. Returns a cleanup function. */
export function connectLive(): () => void {
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = 500;
  let closed = false;
  useLive.setState({ source: 'server' });

  const loadLayout = () => {
    api<MachinePlacement[]>('/layout')
      .then(useLive.getState().setPlacements)
      .catch(() => undefined);
  };
  const open = () => {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${scheme}://${location.host}/ws`);
    socket = ws;
    ws.onopen = () => {
      delay = 500;
      loadLayout();
    };
    ws.onmessage = (e: MessageEvent<string>) => {
      if (socket === ws) receive(JSON.parse(e.data) as ServerMessage);
    };
    ws.onclose = () => {
      if (closed || socket !== ws) return;
      useLive.setState((s) => ({ connection: s.live ? 'lost' : 'connecting' }));
      timer = setTimeout(open, delay);
      delay = Math.min(5000, delay * 1.7);
    };
  };
  open();
  return () => {
    closed = true;
    clearTimeout(timer);
    socket?.close();
  };
}
