import type { CameraControls } from '@react-three/drei';
import { addAfterEffect, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useLive } from '../../store/live';
import { advance, arrive, begin, request, reveal, settle, type Stage, useStage } from '../../store/stage';
import { useTour } from '../../store/tour';
import { useUi } from '../../store/ui';
import { hold, letGo } from '../floors/dissolve';
import { keeper } from '../floors/Floors';
import { machinePorts } from '../machines';
import { type Glide, glideAt, planGlide, revealAt, solidsBetween } from './glide';
import { isOverview, TALL, TALL_OVERVIEW, type View, viewFor } from './views';

/** A picture that took longer than this does not make the camera jump: the move takes that much longer instead. */
const LONGEST_FRAME = 1 / 30;
/** The first move, from further away, when the page opens. */
const OPENING_S = 2.4;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const target = new THREE.Vector3();
const view: View = [0, 0, 0, 0, 0, 0];

interface Move {
  ticket: number;
  glide: Glide;
  t: number;
  /** Share of the way after which the floor is shown. */
  reveal: number;
}
/** The move under way. Kept apart from React because it changes every frame. */
export const move: { current: Move | null } = { current: null };
if (import.meta.env.DEV) Object.assign(window, { __move: move, __stage: useStage });

/**
 * Moves the camera when something else is chosen, and changes floors with it: it waits until the floor is ready, sets
 * off, and shows the floor at the right moment on the way.
 */
export function Director({ covered }: { covered: number }) {
  const controls = useThree((s) => s.controls) as CameraControls | null;
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const asked = useRef<unknown[]>([]);
  const opening = useRef(true);
  /** Only the floor changes: something else moves the camera. */
  const free = useRef(false);
  /** Ticket of the request whose floor takes over after the next picture. */
  const swap = useRef<number | null>(null);

  // Taking hold of the camera ends its move; the floor that was asked for opens all the same.
  useEffect(() => {
    if (!controls) return;
    const stop = () => {
      const m = move.current;
      if (!m) return;
      move.current = null;
      advance((s) => arrive(s, m.ticket));
    };
    controls.addEventListener('controlstart', stop);
    controls.addEventListener('control', stop);
    return () => {
      controls.removeEventListener('controlstart', stop);
      controls.removeEventListener('control', stop);
    };
  }, [controls]);

  // One floor gives way to another between two pictures, with the last one laid over the next.
  useEffect(
    () =>
      addAfterEffect(() => {
        if (swap.current === null) return;
        const ticket = swap.current;
        swap.current = null;
        hold(gl.domElement);
        advance((s) => reveal(s, ticket));
        requestAnimationFrame(letGo);
      }),
    [gl],
  );
  useEffect(
    () => () => {
      move.current = null;
    },
    [],
  );

  useFrame((_, frame) => {
    if (!controls) return;
    const ui = useUi.getState();
    const want = [ui.floorId, ui.cameraTick, ui.closeUp, ui.machinePart];
    if (asked.current.length === 0 || want.some((x, i) => x !== asked.current[i])) {
      // The tour opens floors too, but has a path of its own.
      const moves = asked.current.length === 0 || want.slice(1).some((x, i) => x !== asked.current[i + 1]);
      asked.current = want;
      advance((s) => request(s, ui.floorId));
      free.current = !moves;
    }

    let s = advance(settle);
    if (s.phase === 'PREPARING' && keeper.current?.ready(s.target)) s = set(s, controls);

    const m = move.current;
    if (!m || s.phase !== 'TRANSITIONING' || s.ticket !== m.ticket) return;
    m.t += Math.min(frame, LONGEST_FRAME);
    void controls.setLookAt(...glideAt(m.glide, m.t, view), false);
    const share = m.t / m.glide.seconds;
    if (share >= m.reveal && s.shown !== s.target && swap.current === null) show(s);
    if (share >= 1 && swap.current === null) {
      move.current = null;
      advance((x) => arrive(x, m.ticket));
    }
    // Before the tour and the controls.
  }, -3);

  /** Shows the floor: in the same building with the last picture laid over it, otherwise behind its walls. */
  function show(s: Stage): void {
    if (s.target && s.shown && !still()) swap.current = s.ticket;
    else advance((x) => reveal(x, s.ticket));
  }

  /** Sets off for what has been chosen. */
  function set(s: Stage, c: CameraControls): Stage {
    const ui = useUi.getState();
    const { placements } = useLive.getState();
    const { ticket, shown } = s;
    const aspect = (size.width - covered) / size.height;
    const tall = aspect < TALL && isOverview(ui);
    const to: View | null = free.current
      ? null
      : tall
        ? [...TALL_OVERVIEW]
        : viewFor(ui, placements, machinePorts);
    const next = advance((x) => begin(x, ticket));
    if (!to || useTour.getState().state !== 'off') {
      move.current = null;
      return advance((x) => arrive(x, ticket));
    }
    // Views are composed for a wide picture; step back when the panels leave less room.
    const asIs = tall || (ui.machineId && ui.machinePart !== 'overview');
    const k = asIs ? 1 : THREE.MathUtils.clamp((ui.machineId || ui.focusId ? 1.25 : 1.6) / aspect, 1, 1.8);
    for (let i = 0; i < 3; i++) to[i] = to[i + 3]! + (to[i]! - to[i + 3]!) * k;

    const first = opening.current;
    opening.current = false;
    if (still()) {
      move.current = null;
      void c.setLookAt(...to, false);
      return advance((x) => arrive(x, ticket));
    }
    const { position: p } = c.camera;
    c.getTarget(target);
    const from: View = first
      ? [to[0] - 60, to[1] + 60, to[2] + 90, to[3], to[4], to[5]]
      : [p.x, p.y, p.z, target.x, target.y, target.z];
    const glide = planGlide(
      from,
      to,
      first ? [] : solidsBetween(s.target, placements),
      first ? null : move.current,
      first ? OPENING_S : undefined,
    );
    move.current = { ticket, glide, t: 0, reveal: revealAt(glide, shown, s.target) };
    return next;
  }
  return null;
}
