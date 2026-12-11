import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Part } from '../kit';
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
