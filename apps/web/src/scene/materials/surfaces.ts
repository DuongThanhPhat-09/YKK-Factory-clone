import * as THREE from 'three';

/**
 * Materials shared by the whole scene. Colour lives in vertex attributes, so one material serves every part
 * with the same surface, and parts can be merged into very few draw calls.
 */
export type Surface =
  | 'paint'
  | 'metal'
  | 'dark'
  | 'fabric'
  | 'glass'
  | 'glow'
  /** Building glazing: dark and reflective by day, lit at night. */
  | 'window'
  /** Glazing seen from inside: bright by day, dark at night. */
  | 'daylight'
  /** Wire mesh and grating. uv is in metres. */
  | 'mesh'
  /** Moving webs. uv.x is length in metres; the `aScroll` instance attribute moves them. */
  | 'tape'
  | 'chain'
  | 'chainMetal'
  | 'belt';

/** Web speed in metres per second at normal machine pace. */
export const WEB_SPEED = { tape: 0.34, chain: 0.3, chainMetal: 0.3, belt: 0.5 } as const;
export type WebSurface = keyof typeof WEB_SPEED;
export const isWeb = (s: Surface): s is WebSurface => s in WEB_SPEED;

/** Live values read by the shaders below. */
export const uniforms = {
  /** 0 by day, 1 at night. */
  uNight: { value: 0 },
  /** 0 turns off surface variation (LOW preset). */
  uDetail: { value: 1 },
};
