import { type RenderCallback, useFrame } from '@react-three/fiber';
import { createContext, useContext } from 'react';
import { type Quality, useUi } from '../../store/ui';

/** The floor something belongs to. */
export interface FloorPlace {
  floorId: string;
  quality: Quality;
  /** Whether it is drawn at the moment. Floors that are not stay in the scene, and must not cost anything. */
  on: boolean;
  /** How often it has come into view. */
  times: number;
}
export const FloorContext = createContext<FloorPlace | null>(null);

/** Runs before each picture in which the floor is seen. */
export function useFloorFrame(f: RenderCallback): void {
  const floor = useContext(FloorContext);
  useFrame((state, dt, frame) => {
    if (!floor || floor.on) f(state, dt, frame);
  });
}

/** Quality this floor is drawn at. It follows the chosen one as soon as the floor has been put together anew. */
export function useFloorQuality(): Quality {
  const floor = useContext(FloorContext);
  const chosen = useUi((s) => s.drawnQuality);
  return floor?.quality ?? chosen;
}
