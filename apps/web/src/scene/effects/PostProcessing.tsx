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
}
