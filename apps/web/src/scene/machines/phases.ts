import { isHalted, type MachineStatus } from '@twin/shared';
import { PRESS } from './motion';
import type { MachineModel } from './types';

/*
 * What a machine is doing, as it is seen. This is a reading of the job progress and the status the server reports, not
 * a state of its own: nothing here decides when a job starts or ends.
 */
export type CyclePhase =
  | 'IDLE'
  | 'MATERIAL_LOADING'
  | 'MATERIAL_POSITIONING'
  | 'PROCESSING'
  | 'QUALITY_CHECK'
  | 'MATERIAL_UNLOADING'
  | 'CYCLE_COMPLETE'
  | 'PAUSED'
  | 'STOPPED';

/** The phase that begins at share `from` of the cycle and lasts until the next one. */
export interface PhaseWindow {
  from: number;
  phase: CyclePhase;
}

export const PHASE_LABEL: Record<CyclePhase, string> = {
  IDLE: 'Waiting',
  MATERIAL_LOADING: 'Loading',
  MATERIAL_POSITIONING: 'Positioning',
  PROCESSING: 'Processing',
  QUALITY_CHECK: 'Inspecting',
  MATERIAL_UNLOADING: 'Unloading',
  CYCLE_COMPLETE: 'Cycle complete',
  PAUSED: 'Paused',
  STOPPED: 'Stopped',
};

const HALTED: ReadonlySet<MachineStatus> = new Set<MachineStatus>(['FAULT', 'MAINTENANCE', 'OFFLINE']);

/** Phase at share `p` (0..1) of the cycle. A stopped machine is stopped in whatever it was doing. */
export function phaseAt(
  windows: readonly PhaseWindow[] | undefined,
  p: number,
  status: MachineStatus,
  busy: boolean,
): CyclePhase {
  if (HALTED.has(status)) return 'STOPPED';
  if (!busy) return 'IDLE';
  let phase: CyclePhase = 'PROCESSING';
  for (const w of windows ?? []) if (p >= w.from) phase = w.phase;
  return phase;
}

/** The cycle of a press: the work comes in with the feed, is pressed, and waits for the ram to clear it. */
const PRESS_PHASES: readonly PhaseWindow[] = [
  { from: 0, phase: 'MATERIAL_POSITIONING' },
  { from: PRESS.start, phase: 'PROCESSING' },
  { from: PRESS.lift, phase: 'MATERIAL_UNLOADING' },
  { from: PRESS.top, phase: 'CYCLE_COMPLETE' },
  { from: PRESS.feed, phase: 'MATERIAL_LOADING' },
];

/** The phases of a model: its own, those of its press, or none, for a machine that runs on without a cycle. */
export const phasesOf = (
  model: Pick<MachineModel, 'phases' | 'moving'>,
): readonly PhaseWindow[] | undefined =>
  model.phases ?? (model.moving.some((m) => m.motion.kind === 'press') ? PRESS_PHASES : undefined);
