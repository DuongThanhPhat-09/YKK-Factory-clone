import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Part } from '../kit';
import { inOneDraw } from '../materials/solid';
import { solidKind } from '../materials/surfaces';
import { noRaycast } from '../Parts';

/**
 * Silhouette outline. The shape is first written to the stencil buffer, then drawn slightly inflated wherever the
 * stencil is clear, which leaves only the outer edge.
 */
const maskMaterial = new THREE.MeshBasicMaterial({
  colorWrite: false,
  depthWrite: false,
  depthTest: false,
  transparent: true,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: THREE.AlwaysStencilFunc,
  stencilZPass: THREE.ReplaceStencilOp,
});

const edgeMaterial = (color: string, opacity: number, width: number) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
    // Claim each pixel once, so overlapping faces do not add up.
    stencilZPass: THREE.ReplaceStencilOp,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: `void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.);
      vec3 n = normalize(normalMatrix * normal);
      mv.xyz += n * (-mv.z) * ${width.toFixed(4)};
      gl_Position = projectionMatrix * mv;
    }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity;
      void main(){ gl_FragColor = vec4(uColor, uOpacity); }`,
  });

const MATERIALS = {
  selected: edgeMaterial('#22d3ee', 0.95, 0.0026),
  hover: edgeMaterial('#e6f7ff', 0.6, 0.0016),
};

export function Outline({ parts, kind }: { parts: Part[]; kind: keyof typeof MATERIALS }) {
  const solid = useMemo(
    () => inOneDraw(parts).filter((p) => p.surface === 'solid' || solidKind(p.surface) >= 0),
    [parts],
  );
  return (
    <>
      {solid.map((p) => (
        <mesh
          key={p.surface}
          geometry={p.geometry}
          material={maskMaterial}
          renderOrder={90}
          raycast={noRaycast}
        />
      ))}
      {solid.map((p) => (
        <mesh
          key={`e${p.surface}`}
          geometry={p.geometry}
          material={MATERIALS[kind]}
          renderOrder={91}
          raycast={noRaycast}
        />
      ))}
    </>
  );
}

/** Outline of a plain box, for equipment without a machine model. */
export function BoxOutline({ size, kind }: { size: [number, number, number]; kind: keyof typeof MATERIALS }) {
  const geometry = useMemo(() => new THREE.BoxGeometry(...size).translate(0, size[1] / 2, 0), [size]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <Outline parts={[{ surface: 'paint', geometry }]} kind={kind} />;
}
