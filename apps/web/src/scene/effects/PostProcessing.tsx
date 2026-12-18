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

/** HIGH preset only: ambient occlusion, restrained bloom, anti-aliasing. */
export default function Effects() {
  return (
    <EffectComposer multisampling={0} stencilBuffer>
      <N8AO ref={keepsNoAtlas} halfRes aoRadius={1.6} distanceFalloff={1} intensity={2.2} quality="medium" />
      <Bloom luminanceThreshold={1.05} luminanceSmoothing={0.2} intensity={0.35} mipmapBlur />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <SMAA />
      <Vignette offset={0.25} darkness={0.45} />
    </EffectComposer>
  );
}
