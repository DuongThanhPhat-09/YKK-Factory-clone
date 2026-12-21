import * as THREE from 'three';
import { type Failure, failed, lost, restored } from '../store/graphics';

/** There is no renderer, and why. */
export class GraphicsError extends Error {
  constructor(
    readonly failure: Failure,
    cause?: unknown,
  ) {
    super(failure.detail, { cause });
    this.name = 'GraphicsError';
  }
}

export const TONE_MAPPING = THREE.ACESFilmicToneMapping;

/** What the scene is drawn with: rounded edges, and a stencil for the outline of a machine. */
const WANTED: WebGLContextAttributes = {
  alpha: true,
  depth: true,
  stencil: true,
  antialias: true,
  premultipliedAlpha: true,
  preserveDrawingBuffer: false,
  powerPreference: 'high-performance',
};
