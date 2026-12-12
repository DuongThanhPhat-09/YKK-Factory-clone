import { useEffect, useMemo } from 'react';
import type { Part } from './kit';
import { inOneDraw } from './materials/solid';
import { castsShadow, MATERIALS } from './materials/surfaces';

export const noRaycast = () => null;

/** Merged geometry, one draw call for everything solid and one for each other surface. */
export function Parts({ parts, shadows = true }: { parts: Part[]; shadows?: boolean }) {
  const drawn = useMemo(() => inOneDraw(parts), [parts]);
  // Whoever made the parts disposes of them, but does not know of what was merged here.
  useEffect(
    () => () => {
      for (const p of drawn) if (!parts.includes(p)) p.geometry.dispose();
    },
    [drawn, parts],
  );
  return (
    <>
      {drawn.map((p) => (
        <mesh
          key={p.surface}
          geometry={p.geometry}
          material={MATERIALS[p.surface]}
          castShadow={shadows && castsShadow(p.surface)}
          receiveShadow={p.surface !== 'glow'}
          raycast={noRaycast}
        />
      ))}
    </>
  );
}
