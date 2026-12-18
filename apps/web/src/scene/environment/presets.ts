import type * as THREE from 'three';
import type { LightingPreset, Quality } from '../../store/ui';

export interface LightSetup {
  /** Zenith, horizon, below the horizon. */
  sky: [string, string, string];
  /** Sky colour, ground colour, intensity. */
  hemi: [string, string, number];
  /** Main light: sun or moon outside, ceiling lights inside. */
  sun: [string, number];
  /** Opposite side, no shadow. */
  fill: [string, number];
  /** Reflections. */
  env: number;
  /** Shadow strength, 0 to 1. */
  shadow: number;
  /** 1 turns on night-time windows and light pools. */
  night: number;
}

const SKY: Record<LightingPreset, LightSetup['sky']> = {
  DAY: ['#6f9cc9', '#c3d2dd', '#8d9a93'],
  NIGHT: ['#04070e', '#14223a', '#0a111c'],
  INSPECTION: ['#8f98a1', '#bcc3c9', '#8f969c'],
};

const OUTSIDE: Record<LightingPreset, Omit<LightSetup, 'sky'>> = {
  DAY: {
    hemi: ['#c4d9ef', '#6f6d60', 0.95],
    sun: ['#fff0d6', 2.7],
    fill: ['#a8c8ea', 0.35],
    env: 0.5,
    shadow: 0.9,
    night: 0,
  },
  NIGHT: {
    hemi: ['#3c5378', '#141a22', 0.55],
    sun: ['#86a6dc', 0.5],
    fill: ['#4a6ba0', 0.25],
    env: 0.16,
    shadow: 0.7,
    night: 1,
  },
  INSPECTION: {
    hemi: ['#ffffff', '#a8a8a4', 1.5],
    sun: ['#ffffff', 1.3],
    fill: ['#ffffff', 0.8],
    env: 0.7,
    shadow: 0.45,
    night: 0,
  },
};
const INSIDE: Record<LightingPreset, Omit<LightSetup, 'sky'>> = {
  DAY: {
    // A little less even light than the lamps alone would give, so that what comes in at the windows shows: the middle
    // of a deep floor is the dimmest part of it by day.
    hemi: ['#d6e2ee', '#5c5a55', 0.48],
    sun: ['#fff4e4', 1.3],
    fill: ['#b3cdea', 0.35],
    env: 0.5,
    shadow: 0.85,
    night: 0,
  },
  NIGHT: {
    hemi: ['#51658a', '#1c2028', 0.4],
    sun: ['#ffe3bb', 1],
    fill: ['#5f86c4', 0.3],
    env: 0.28,
    shadow: 0.95,
    night: 1,
  },
  INSPECTION: {
    hemi: ['#ffffff', '#9c9c98', 1.1],
    sun: ['#ffffff', 1.05],
    fill: ['#ffffff', 0.75],
    env: 0.75,
    shadow: 0.4,
    night: 0,
  },
};

export const setupFor = (preset: LightingPreset, inside: boolean): LightSetup => ({
  sky: SKY[preset],
  ...(inside ? INSIDE : OUTSIDE)[preset],
});

/**
 * Sun shadows for a quality: none on LOW or while the graphics are at their barest, one map otherwise. The map is no
 * larger than the area it covers needs: a floor is 76 m across, so 2048 texels give about 4 cm each.
 */
export const shadowSetup = (quality: Quality, bare: boolean) => ({
  cast: quality !== 'LOW' && !bare,
  size: quality === 'HIGH' ? 4096 : 2048,
});

/**
 * Light inside a floor that comes from no lamp of its own: the pools that the ceiling lamps leave at night, and the
 * daylight that falls in through the windows by day. Both are worked out in the shaders (see materials/surfaces).
 */
export const interiorLight = (setup: LightSetup, inside: boolean) => ({
  pools: inside ? setup.night : 0,
  // The inspection light is even and soft: it casts no patches of sun.
  windows: inside ? (1 - setup.night) * Math.min(1, Math.max(0, (setup.shadow - 0.5) * 3)) : 0,
});

/**
 * Close to a machine, the fill light comes from over the viewer's shoulder and a little higher, so that what faces the
 * camera is lit evenly and edges keep a soft shade. The same light, so no shader changes: only where it is and how
 * bright.
 */
export function inspectionFill(
  camera: THREE.Vector3,
  target: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.copy(camera).sub(target);
  const flat = Math.hypot(out.x, out.z) || 1;
  // Turned a little to one side and raised, then far enough that it shines like the sun does.
  out.set(out.x / flat + (out.z / flat) * 0.35, 0.9, out.z / flat - (out.x / flat) * 0.35).normalize();
  return out.multiplyScalar(60).add(target);
}
