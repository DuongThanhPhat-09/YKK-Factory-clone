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

/**
 * Plays the animations of a file. As with the built-in figure, the moment shown follows from the simulation and from the
 * distance walked, not from the time that has passed on screen. From one activity to the next it changes over softly.
 */
export class AssetPlayer {
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<Activity, THREE.AnimationAction>();

  constructor(
    root: THREE.Object3D,
    clips: readonly THREE.AnimationClip[],
    private readonly asset: PersonAsset,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    for (const [activity, name] of Object.entries(asset.clips) as [Activity, string][]) {
      const clip = clips.find((c) => c.name === name);
      if (!clip) throw new Error(`No animation "${name}" in ${asset.url}`);
      const action = this.mixer.clipAction(clip);
      action.play();
      action.setEffectiveWeight(0);
      this.actions.set(activity, action);
    }
  }

  /** `seconds` since the activity began, `walked` metres on this way, `dt` seconds since the last picture. */
  show(activity: Activity, seconds: number, walked: number, moving: boolean, dt: number): void {
    const walks = moving && this.actions.has('WALKING');
    const wanted = this.actions.get(walks ? 'WALKING' : activity) ?? this.actions.get('IDLE');
    const k = Math.min(1, dt * 6);
    for (const action of new Set(this.actions.values())) {
      const weight = action.getEffectiveWeight();
      action.setEffectiveWeight(weight + ((action === wanted ? 1 : 0) - weight) * k);
    }
    if (wanted) {
      const length = Math.max(1e-6, wanted.getClip().duration);
      wanted.time = walks ? ((walked / this.asset.stride) * length) % length : seconds % length;
    }
    this.mixer.update(0);
  }
  dispose(): void {
    this.mixer.stopAllAction();
  }
}
