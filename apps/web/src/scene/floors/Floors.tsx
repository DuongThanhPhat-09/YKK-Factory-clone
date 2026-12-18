import { useFrame, useThree } from '@react-three/fiber';
import { type BuildingId, buildingById } from '@twin/shared';
import { startTransition, useEffect, useState } from 'react';
import type * as THREE from 'three';
import { useLive } from '../../store/live';
import { useStage } from '../../store/stage';
import { useUi } from '../../store/ui';
import { budgetFor, preparing } from '../coordinator';
import { Interior } from '../Interior';
import { Keeper, type Kept } from './keeper';

/** Milliseconds a picture that may go to preparing floors: while somebody waits for one, and otherwise. */
const URGENT_MS = 14;
const SPARE_MS = 4;

/** Set while the scene is there. The camera asks it whether a floor can be shown (see camera/Director). */
export const keeper: { current: Keeper | null } = { current: null };

/** The inside of every floor, kept ready. At most two are drawn at a time. */
export function Floors() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const [floors, setFloors] = useState<Kept[]>([]);
  // React puts a floor together between other things, and lets what is urgent go first.
  const [mine] = useState(() => new Keeper((list) => startTransition(() => setFloors(list))));
  useEffect(() => {
    keeper.current = mine;
    if (import.meta.env.DEV) Object.assign(window, { __keeper: mine });
    return () => {
      keeper.current = null;
      mine.close();
    };
  }, [mine]);

  useFrame(({ camera }) => {
    const { phase, target, shown, leaving } = useStage.getState();
    const { drawnQuality: quality } = useUi.getState();
    const { live, placements } = useLive.getState();
    // Nothing is prepared while the camera moves: the picture comes first.
    const budget = phase === 'PREPARING' ? URGENT_MS : phase === 'IDLE' ? SPARE_MS : 0;
    if (!live) return;
    mine.work(
      { gl, scene, camera: camera as THREE.Camera, effects: quality === 'HIGH' },
      { target, shown, leaving, quality, placements, walked: live.flow.people !== undefined },
      budget,
    );
  });

  return (
    <>
      {floors.map((k) => (
        <Interior
          key={k.key}
          kept={k}
          floor={buildingById
            .get(k.floorId.slice(0, 2) as BuildingId)!
            .floors.find((f) => f.id === k.floorId)!}
          keeper={mine}
        />
      ))}
    </>
  );
}
