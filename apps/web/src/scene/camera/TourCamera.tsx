import type { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { shade, useTour } from '../../store/tour';
import { useUi } from '../../store/ui';
import { useStage } from '../../store/stage';
import { ahead } from '../floors/keeper';
import {
  STILL_S,
  TOUR_STOPS,
  tourAhead,
  tourFloor,
  tourPath,
  tourShade,
  tourStill,
  tourStop,
  tourView,
} from './tour';
import type { View } from './views';

/** Seconds over which the picture goes dark when the tour starts from somewhere else than the whole site. */
const CUT = 0.45;
/** A frame that took longer than this does not make the camera jump. */
const LONGEST_FRAME = 1 / 20;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const view: View = [0, 0, 0, 0, 0, 0];

/** Where the tour is. Kept apart from React, and from the store, because it changes every frame. */
export const reel = { t: 0, lead: 0 };
if (import.meta.env.DEV) Object.assign(window, { __reel: reel });

/**
 * Takes the camera round while the tour runs. Any movement of the camera by hand, and any choice that moves it, ends
 * the tour where it is.
 */
export function TourCamera() {
  const controls = useThree((s) => s.controls) as CameraControls | null;
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const state = useTour((s) => s.state);
  const path = useMemo(() => tourPath(size.width / size.height), [size]);
  const floor = useRef<string | null | undefined>(undefined);
  const on = state !== 'off';

  useEffect(() => {
    if (!controls || !on) return;
    const { end } = useTour.getState();
    controls.addEventListener('controlstart', end);
    controls.addEventListener('control', end);
    const off = useUi.subscribe((s, was) => {
      if (s.cameraTick !== was.cameraTick) end();
    });
    return () => {
      controls.removeEventListener('controlstart', end);
      controls.removeEventListener('control', end);
      off();
      ahead.floorId = null;
      if (shade.el) shade.el.style.opacity = '0';
    };
  }, [controls, on]);

  useEffect(() => {
    if (!on) return;
    const [x, y, z] = tourView(path, 0, view);
    const there = camera.position.distanceTo({ x, y, z } as typeof camera.position) < 6;
    reel.t = 0;
    reel.lead = there && useUi.getState().entered === null ? 0 : CUT;
    floor.current = undefined;
    // The path is for this start only: a window that changes its size does not begin the tour again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  useFrame((_, frame) => {
    const tour = useTour.getState();
    if (tour.state !== 'running' || !controls) return;
    // A floor that is not ready yet opens a little later. It is dark meanwhile.
    if (useStage.getState().phase === 'PREPARING') return;
    const dt = Math.min(frame, LONGEST_FRAME);
    if (reel.lead > 0) {
      // Dark first, then the first picture.
      reel.lead -= dt;
      if (shade.el) shade.el.style.opacity = String(Math.min(1, 1 - reel.lead / CUT));
      if (reel.lead > 0) return;
    }
    const fresh = floor.current === undefined;
    if (!fresh) reel.t += dt;
    const cuts = still();
    const stop = cuts ? Math.floor(reel.t / STILL_S) : tourStop(path, reel.t);
    if (cuts ? stop >= TOUR_STOPS.length : reel.t >= path.length) {
      tour.end();
      useUi.getState().overview();
      return;
    }
    const t = cuts ? tourStill(path, stop) : reel.t;
    const open = tourFloor(path, t);
    if (open !== floor.current) {
      floor.current = open;
      useUi.getState().showFloor(open);
    }
    ahead.floorId = tourAhead(path, t);
    if (stop !== tour.stop) useTour.setState({ stop });
    tourView(path, t, view);
    void controls.setLookAt(...view, false);
    if (shade.el) {
      const dark = cuts ? 0 : tourShade(path, t);
      // Coming back from the first cut.
      const back = fresh || reel.t < CUT ? Number(shade.el.style.opacity) - dt / CUT : 0;
      shade.el.style.opacity = String(Math.max(dark, back, 0));
    }
    // Before the controls bring the camera to where it was told to be.
  }, -2);
  return null;
}
