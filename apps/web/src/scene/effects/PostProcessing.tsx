import { useFrame, useThree } from '@react-three/fiber';
import { N8AOPostPass } from 'n8ao';
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  RenderPass,
  SMAAEffect,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { Stagehand } from '../floors/warm';
import type { Work } from '../floors/workshop';

/**
 * The ambient occlusion pass keeps an atlas of depth images in a helper of its own, which its library does not give
 * back when the pass is taken away: each time the HIGH preset was left, one more stayed on the graphics card. It is
 * let go of when the pass goes. The pass builds it again on its next picture, should it still be there.
 */
export const keepsNoAtlas = (pass: unknown) => () =>
  (pass as { depthMipAtlas?: { releaseTarget?: () => void } } | null)?.depthMipAtlas?.releaseTarget?.();

/**
 * HIGH preset only: ambient occlusion, restrained bloom, tone mapping, anti-aliasing and a vignette, drawn in this
 * order. The effects after the ambient occlusion share one pass, as they did under @react-three/postprocessing.
 *
 * The passes make their shaders the first time they draw. Made then, the first picture at HIGH waited 0.42 to 0.47 s
 * for the driver (seven ambient occlusion shaders alone took 308 ms). So the passes are put together while the picture
 * is still drawn at the quality before, and go through one picture in which every draw only compiles its shader
 * (`rehearse`): the driver does that on threads of its own, and the first real picture finds them ready.
 */
export interface Pipeline {
  composer: EffectComposer;
  camera: THREE.Camera;
  scene: THREE.Scene;
  dispose(): void;
}

const size = new THREE.Vector2();

export function createPipeline(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Pipeline {
  const composer = new EffectComposer(gl, {
    stencilBuffer: true,
    multisampling: 0,
    frameBufferType: THREE.HalfFloatType,
  });
  composer.addPass(new RenderPass(scene, camera));
  const ao = new N8AOPostPass(scene, camera);
  Object.assign(ao.configuration, { aoRadius: 1.6, distanceFalloff: 1, intensity: 2.2, halfRes: true });
  ao.setQualityMode('Medium');
  composer.addPass(ao);
  const bloom = new BloomEffect({ luminanceThreshold: 1.05, luminanceSmoothing: 0.2, mipmapBlur: true });
  bloom.intensity = 0.35;
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  composer.addPass(
    new EffectPass(
      camera,
      bloom,
      tone,
      new SMAAEffect(),
      new VignetteEffect({ offset: 0.25, darkness: 0.45 }),
    ),
  );
  gl.getSize(size);
  composer.setSize(size.x, size.y);
  return {
    composer,
    camera,
    scene,
    dispose() {
      keepsNoAtlas(ao)();
      composer.dispose();
    },
  };
}

/** Passes put together ahead of time, waiting to be shown. */
let spare: Pipeline | null = null;

/** Lets go of passes that were prepared but are no longer going to be shown. */
export function dropSpare(): void {
  spare?.dispose();
  spare = null;
}

/**
 * Goes through one picture of the passes with every draw turned into a compile (those numbered within `draw` are
 * drawn), and tells how many draws there were, so that the driver makes all their
 * shaders, for the render targets and the tone mapping they will be drawn with, without the picture waiting for it.
 * The render targets are made on the way. The scene itself is not drawn: its shaders are prepared with the floors.
 */
export function rehearse(gl: THREE.WebGLRenderer, p: Pipeline, draw?: { from: number; to: number }): number {
  const render = gl.render;
  let n = 0;
  const before = gl.getRenderTarget();
  const tone = gl.toneMapping;
  const clear = gl.autoClear;
  gl.toneMapping = THREE.NoToneMapping;
  gl.autoClear = true;
  gl.render = (scene, camera) => {
    if (scene === p.scene) return;
    if (draw && n >= draw.from && n < draw.to) render.call(gl, scene, camera);
    else gl.compile(scene, camera);
    n++;
  };
  try {
    gl.getSize(size);
    p.composer.setSize(size.x, size.y);
    p.composer.render(0);
  } finally {
    gl.render = render;
    gl.toneMapping = tone;
    gl.autoClear = clear;
    gl.setRenderTarget(before);
  }
  return n;
}

/** Render targets held by the passes, found by looking through what they hold, a few levels deep. */
export function targetsOf(root: object): THREE.WebGLRenderTarget[] {
  const found = new Set<THREE.WebGLRenderTarget>();
  const seen = new Set<object>();
  const look = (o: unknown, depth: number) => {
    if (!o || typeof o !== 'object' || seen.has(o) || depth > 4) return;
    seen.add(o);
    if (o instanceof THREE.WebGLRenderTarget) return void found.add(o);
    // What is drawn, and the renderer, are not the passes' own.
    if (o instanceof THREE.Object3D || o instanceof THREE.WebGLRenderer || o instanceof THREE.Texture) return;
    for (const v of Array.isArray(o) ? o : Object.values(o)) look(v, depth + 1);
  };
  look(root, 0);
  return [...found];
}

/**
 * Getting HIGH ready, a step at a time: the passes are made, their render targets set up one by one (22 ms all at
 * once), and the passes rehearsed. They are kept for `Effects` to take.
 */
export function* prepareEffects(s: Stagehand): Work {
  if (spare && (spare.camera !== s.camera || spare.scene !== s.scene)) dropSpare();
  spare ??= createPipeline(s.gl, s.scene, s.camera);
  yield;
  for (const t of targetsOf(spare.composer)) {
    s.gl.initRenderTarget(t);
    yield;
  }
  rehearse(s.gl, spare);
  yield;
}

/**
 * Draws the passes once, still without the scene, once their shaders are compiled: a shader is only finished by the
 * driver the first time something is drawn with it. What reaches the screen is drawn over by the picture that
 * follows in the same frame.
 */
export function* drawEffects(s: Stagehand): Work {
  if (!spare) return;
  // All at once, the driver took 55 ms over it.
  const draws = rehearse(s.gl, spare);
  for (let from = 0; from < draws; from += DRAWS_AT_ONCE) {
    yield 'wait';
    if (spare) rehearse(s.gl, spare, { from, to: from + DRAWS_AT_ONCE });
  }
}

/** Draws of the passes made in one picture while they are got ready. */
const DRAWS_AT_ONCE = 4;

/** Draws the picture through the passes, which take over from the renderer's own drawing while they are shown. */
export default function Effects() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const pipe = useRef<Pipeline | null>(null);
  const applied = useRef({ w: -1, h: -1, ratio: -1 });

  useEffect(() => {
    let p = spare;
    spare = null;
    if (!p || p.camera !== camera || p.scene !== scene) {
      p?.dispose();
      p = createPipeline(gl, scene, camera);
    }
    pipe.current = p;
    applied.current = { w: -1, h: -1, ratio: -1 };
    // The passes do the tone mapping and clear for themselves.
    const tone = gl.toneMapping;
    const clear = gl.autoClear;
    gl.toneMapping = THREE.NoToneMapping;
    gl.autoClear = false;
    return () => {
      gl.toneMapping = tone;
      gl.autoClear = clear;
      pipe.current = null;
      // Kept for a moment: mounted again at once (as React does in development), the passes are taken back as they
      // are, with their shaders. Otherwise they go.
      dropSpare();
      spare = p;
      setTimeout(() => {
        if (spare === p) dropSpare();
      });
    };
  }, [gl, scene, camera]);

  useFrame((_, dt) => {
    const p = pipe.current;
    // Taking over the drawing, this has to draw something even in the moment before its passes are there.
    if (!p) return gl.render(scene, camera);
    gl.getSize(size);
    const ratio = gl.getPixelRatio();
    const a = applied.current;
    if (size.x !== a.w || size.y !== a.h || ratio !== a.ratio) {
      p.composer.setSize(size.x, size.y);
      applied.current = { w: size.x, h: size.y, ratio };
    }
    const clear = gl.autoClear;
    gl.autoClear = true;
    p.composer.render(dt);
    gl.autoClear = clear;
  }, 1);
  return null;
}
