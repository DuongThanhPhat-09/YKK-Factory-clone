import {
  type LiveState,
  MACHINES,
  type MachinePlacement,
  type MachineStatus,
  type ServerMessage,
} from '@twin/shared';
import { create } from 'zustand';

export type Placements = Record<string, MachinePlacement>;

interface LiveStore {
  live: LiveState | null;
  connection: 'connecting' | 'open' | 'lost';
  placements: Placements;
}

const defaults: Placements = Object.fromEntries(
  MACHINES.map((m) => [m.id, { machineId: m.id, x: m.x, z: m.z, rotation: m.rotation }]),
);

export const useLive = create<LiveStore>(() => ({
  live: null,
  connection: 'connecting',
  placements: defaults,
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

/** Whole states taken in so far: one more after each start, or start again, of the simulation. */
export const snapshots = { n: 0 };

/** Takes in a message of the simulation. */
export function receive(message: ServerMessage): void {
  if (message.type === 'snapshot') snapshots.n++;
  useLive.setState({ live: message.data, connection: 'open' });
}
