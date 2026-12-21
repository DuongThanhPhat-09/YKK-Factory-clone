import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useGraphics } from '../store/graphics';
import { useStage } from '../store/stage';
import { type Quality, useUi } from '../store/ui';
import { budgetFor, preparing } from './coordinator';
import { compile, linked, meshesIn, occasional, type Stagehand } from './floors/warm';
import type { Work } from './floors/workshop';
import { LEVELS, useDegraded } from './quality';

/**
 * Another quality, or leaving out the shadows when the picture is slow, takes other shaders for everything there is:
 * effects draw the picture into an image first, and shadows or none are written into every shader. Compiled when they
 * were first needed, some fifty of them stopped the picture for two seconds. So they are compiled first, a few
 * between two pictures, while the picture goes on as it was, and the change is drawn when they are ready.
 */

/** What the picture is drawn with. */
export interface Look {
  quality: Quality;
  /** Without shadows, as the last level of simplifying a slow picture. */
  bare: boolean;
}

/** What a look asks of the renderer that decides on shaders. */
export const settingsOf = (l: Look) => ({
  effects: l.quality === 'HIGH',
  shadowMap: l.quality !== 'LOW',
  sunCasts: l.quality !== 'LOW' && !l.bare,
});

/** Whether a picture drawn with `to` needs shaders that one drawn with `from` does not. */
export function needsShaders(from: Look, to: Look): boolean {
  const a = settingsOf(from);
  const b = settingsOf(to);
  return a.effects !== b.effects || a.shadowMap !== b.shadowMap || a.sunCasts !== b.sunCasts;
}

/**
 * What else is put together anew for another quality, which can be made ready before it is shown: `prepare` makes
 * it, with its shaders, while the picture is still drawn as before; `settle` lets go of what was made for a quality
 * that was not drawn after all. By name, so that loading a module again replaces its entry.
 */
export const aheadOfQuality = new Map<
  string,
  {
    prepare: (s: Stagehand, quality: Quality) => Work;
    settle: (quality: Quality) => void;
  }
>();

/** What the effects module gives for getting its passes ready before they are shown. */
export interface EffectsModule {
  prepareEffects: (s: Stagehand) => Work;
  drawEffects: (s: Stagehand) => Work;
  dropSpare: () => void;
}

/**
 * Has everything under `root` compiled for `to`, after loading what has to be there first. With `effects`, the passes
 * of the effects are put together and their shaders compiled too.
 */
export function* prepare(
  s: Stagehand,
  root: THREE.Object3D,
  effects: Promise<EffectsModule> | null,
  quality?: Quality,
): Work {
  let mod: EffectsModule | null = null;
  let ready = effects === null;
  effects?.then(
    (m) => {
      mod = m;
      ready = true;
    },
    () => (ready = true),
  );
  while (!ready) yield 'wait';
  yield* compile(s, [...meshesIn(root), ...(occasional as Set<THREE.Mesh>)]);
  if (quality) for (const a of aheadOfQuality.values()) yield* a.prepare(s, quality);
  if (mod) yield* (mod as EffectsModule).prepareEffects(s);
  yield* linked(s.gl);
  if (mod) yield* (mod as EffectsModule).drawEffects(s);
}

const keyOf = (l: Look) => `${l.quality}${l.bare ? ' bare' : ''}`;

/** Follows the chosen quality, and the shadows of a slow picture, once the shaders for them are ready. */
export function QualityStage({
  loadEffects,
  toneMapping,
}: {
  loadEffects: () => Promise<EffectsModule>;
  /** The renderer's own, which effects turn off while they are there. */
  toneMapping: THREE.ToneMapping;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const job = useRef<{ key: string; work: Work } | null>(null);
  const effects = useRef<EffectsModule | null>(null);

  /** Gives up the preparation under way, which can no longer be shown. */
  const drop = () => {
    job.current?.work.return();
    job.current = null;
    preparing.quality = false;
  };
  useEffect(() => drop, []);

  useFrame(({ camera }, delta) => {
    // Effects come after there is a picture to add them to.
    if (useGraphics.getState().phase !== 'ready') return;
    const wanted: Look = { quality: useUi.getState().quality, bare: useDegraded.getState().level >= LEVELS };
    const drawn: Look = { quality: useUi.getState().drawnQuality, bare: useDegraded.getState().bare };
    const show = () => {
      job.current = null;
      preparing.quality = false;
      // Passes made for a HIGH that was not chosen after all.
      if (!settingsOf(wanted).effects) effects.current?.dropSpare();
      for (const a of aheadOfQuality.values()) a.settle(wanted.quality);
      if (drawn.quality !== wanted.quality) useUi.setState({ drawnQuality: wanted.quality });
      if (drawn.bare !== wanted.bare) useDegraded.setState({ bare: wanted.bare });
    };
    if (keyOf(wanted) === keyOf(drawn)) return drop();
    if (!needsShaders(drawn, wanted)) {
      drop();
      return show();
    }
    if (job.current?.key !== keyOf(wanted)) {
      // Asked for something else before it was ready: that goes on where the two agree (see aheadOfQuality).
      drop();
      const to = settingsOf(wanted);
      const casting = new Map<THREE.Light, boolean>();
      scene.traverse((o) => {
        if (o instanceof THREE.Light && o.userData['sun']) casting.set(o, to.sunCasts);
      });
      const s: Stagehand = {
        gl,
        scene,
        camera,
        effects: to.effects,
        shadows: { map: to.shadowMap, casting },
        toneMapping,
      };
      // Passes that are shown already are not made again: only the shaders of the scene change.
      const passes =
        to.effects && !settingsOf(drawn).effects ? loadEffects().then((m) => (effects.current = m)) : null;
      const quality = wanted.quality !== drawn.quality ? wanted.quality : undefined;
      job.current = { key: keyOf(wanted), work: prepare(s, scene, passes, quality) };
      preparing.quality = true;
    }
    const budget = budgetFor('quality', {
      phase: useStage.getState().phase,
      quality: true,
      frameMs: delta * 1000,
    });
    const until = performance.now() + budget;
    try {
      while (performance.now() < until) {
        const step = job.current.work.next();
        if (step.done) return show();
        if (step.value === 'wait') return;
      }
    } catch (e) {
      // What could not be prepared is compiled when it is drawn.
      console.error('Preparing the quality failed', e);
      show();
    }
  });
  return null;
}
