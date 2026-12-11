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
