import type { LightingPreset } from '../../store/ui';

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
