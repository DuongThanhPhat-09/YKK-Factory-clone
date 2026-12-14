import type { Activity } from '@twin/shared';
import * as THREE from 'three';

/**
 * Figures from a file instead of the built-in one. Put a rigged GLB in `public/models`, set `url` to it, and name its
 * animations here: everything else stays as it is. Ahead has to be +z in the file, as is usual; `turn` is there for
 * files in which it is not.
 */
export interface PersonAsset {
  url: string;
  /** Animation for each activity. What is left out stands still. */
  clips: Partial<Record<Activity, string>>;
  /** Metres walked in one round of the walking animation, so that its feet do not slide. */
  stride: number;
  turn?: number;
  scale?: number;
}
export const PERSON_ASSET: PersonAsset | null = null;
