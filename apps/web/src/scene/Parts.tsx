import type { Part } from './kit';
import { castsShadow, MATERIALS } from './materials/surfaces';

export const noRaycast = () => null;

/** Merged geometry, one draw call per surface. */
export function Parts({ parts, shadows = true }: { parts: Part[]; shadows?: boolean }) {
  return (
    <>
      {parts.map((p) => (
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
