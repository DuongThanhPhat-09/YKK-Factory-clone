import { create } from 'zustand';

/**
 * What the picture shows, as opposed to what has been asked for (see store/ui). The two differ while the next floor is
 * being prepared and while the camera is on its way.
 *
 * IDLE → PREPARING → TRANSITIONING → COMPLETED → IDLE. A new request may come at any time; it takes the place of the
 * one before, and whatever still refers to that by its ticket has no effect any more.
 */
export type Phase = 'IDLE' | 'PREPARING' | 'TRANSITIONING' | 'COMPLETED';

export interface Stage {
  phase: Phase;
  /** Number of the last request. */
  ticket: number;
  /** Floor asked for last, or null for the buildings from outside. */
  target: string | null;
  /** Floor the buildings are opened for: their walls and roofs move as soon as the camera does. */
  open: string | null;
  /** Floor whose machines, goods and people are drawn. */
  shown: string | null;
  /** Floor of another building that is still seen until its walls have closed. */
  leaving: string | null;
}

export const START: Stage = {
  phase: 'IDLE',
  ticket: 0,
  target: null,
  open: null,
  shown: null,
  leaving: null,
};

const buildingOf = (floorId: string | null) => floorId?.slice(0, 2) ?? null;
/** Whether a step belongs to the request under way. */
const current = (s: Stage, ticket: number, phase: Phase) => s.ticket === ticket && s.phase === phase;

/** Asks for a floor, or for another view of the same one. */
export const request = (s: Stage, target: string | null): Stage => ({
  ...s,
  phase: 'PREPARING',
  ticket: s.ticket + 1,
  target,
});

/** The floor is ready: the camera sets off. */
export function begin(s: Stage, ticket: number): Stage {
  if (!current(s, ticket, 'PREPARING')) return s;
  const apart = s.shown !== null && buildingOf(s.shown) !== buildingOf(s.target);
  return { ...s, phase: 'TRANSITIONING', open: s.target, leaving: apart ? s.shown : null };
}

/** The floor takes the place of the one before. */
export const reveal = (s: Stage, ticket: number): Stage =>
  current(s, ticket, 'TRANSITIONING') && s.shown !== s.target ? { ...s, shown: s.target } : s;

/** The camera is there, or has been taken over by hand. */
export const arrive = (s: Stage, ticket: number): Stage =>
  current(s, ticket, 'TRANSITIONING') ? { ...s, phase: 'COMPLETED', shown: s.target, leaving: null } : s;

export const settle = (s: Stage): Stage => (s.phase === 'COMPLETED' ? { ...s, phase: 'IDLE' } : s);

/**
 * Whether the inside of a floor is drawn. The one that comes next is there from the start if it is in another building,
 * behind walls that are only just opening; within a building it would cover the one that is still being looked at.
 */
export function isDrawn(s: Stage, floorId: string): boolean {
  if (floorId === s.shown || floorId === s.leaving) return true;
  return floorId === s.open && buildingOf(s.shown) !== buildingOf(floorId);
}

/** Whether names float over a floor: not while the camera is on its way, when they would hang over a closed roof. */
export const isNamed = (s: Stage, floorId: string): boolean =>
  s.shown === floorId && s.phase !== 'TRANSITIONING';

export const useStage = create<Stage>(() => START);

/** Takes one of the steps above. */
export function advance(step: (s: Stage) => Stage): Stage {
  const before = useStage.getState();
  const after = step(before);
  if (after !== before) useStage.setState(after);
  return after;
}
