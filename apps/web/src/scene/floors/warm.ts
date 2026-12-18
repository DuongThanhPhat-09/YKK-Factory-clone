import * as THREE from 'three';
import { handed, IN_FLIGHT, inFlight } from '../coordinator';
import type { Work } from './workshop';

/**
 * Gets the graphics card ready for things that are not shown yet, so that nothing is left to do when they are:
 * compiling a shader while the picture waits for it took over a second when the first floor was opened.
 */
export interface Stagehand {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  /** The picture goes through effects, which takes other shaders than drawing to the screen. */
  effects: boolean;
  /**
   * Shadows as they are to be, when that is not how the picture is drawn now: whether there are shadow maps, and which
   * lights cast shadows. Both decide on the shaders.
   */
  shadows?: { map: boolean; casting: ReadonlyMap<THREE.Light, boolean> };
  /**
   * Tone mapping of the picture drawn straight to the screen. Effects turn the renderer's off while they are there
   * and do it themselves, so a picture without them has to be told.
   */
  toneMapping?: THREE.ToneMapping;
}

/**
 * Things drawn only now and then, such as the outline of a building that is pointed at: their shaders are made with
 * those of the floors, so that the picture never waits for one when they appear.
 */
export const occasional = new Set<THREE.Mesh | THREE.LineSegments>();

/** Layer that only this module draws. */
const LAYER = 31;
const inFront = new THREE.OrthographicCamera(-400, 400, 400, -400, 0.1, 2000);
inFront.position.set(0, 900, 0);
inFront.rotation.x = -Math.PI / 2;
inFront.layers.set(LAYER);
inFront.updateMatrixWorld();
let offscreen: THREE.WebGLRenderTarget | null = null;
const viewport = new THREE.Vector4();

type Drawn = THREE.Mesh | THREE.InstancedMesh | THREE.SkinnedMesh;
export function meshesIn(root: THREE.Object3D): Drawn[] {
  const out: Drawn[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && (o.material as THREE.Material).visible) out.push(o);
  });
  return out;
}

/** Runs `f` as if the picture were being drawn, without touching it. */
function aside(s: Stagehand, f: () => void): void {
  const { gl } = s;
  const before = gl.getRenderTarget();
  const map = gl.shadowMap.enabled;
  const tone = gl.toneMapping;
  if (!s.effects && s.toneMapping !== undefined) gl.toneMapping = s.toneMapping;
  const cast = new Map<THREE.Light, boolean>();
  if (s.shadows) {
    gl.shadowMap.enabled = s.shadows.map;
    for (const [light, on] of s.shadows.casting) {
      cast.set(light, light.castShadow);
      light.castShadow = on;
    }
  }
  // Effects leave their last image as the target between two pictures: without them, the screen is meant.
  gl.setRenderTarget(s.effects ? (offscreen ??= new THREE.WebGLRenderTarget(1, 1)) : null);
  try {
    f();
  } finally {
    gl.setRenderTarget(before);
    gl.shadowMap.enabled = map;
    gl.toneMapping = tone;
    for (const [light, on] of cast) light.castShadow = on;
  }
}

/** What makes two meshes need different shaders, short of asking the renderer. */
const kindOf = (m: Drawn): string => {
  const instanced = m instanceof THREE.InstancedMesh;
  const mat = m.material as THREE.Material;
  return [
    mat.uuid,
    mat.transparent,
    instanced,
    instanced && m.instanceColor !== null,
    m instanceof THREE.SkinnedMesh,
    Object.keys(m.geometry.attributes).sort(),
  ].join();
};

/**
 * Has the driver compile what these meshes need. It does so on threads of its own; `linked` tells when it is done.
 * It waits while the driver has enough to do (see coordinator), unless `queue` is false.
 */
export function* compile(s: Stagehand, meshes: readonly Drawn[], queue = true): Work {
  const seen = new Set<string>();
  for (const m of meshes) {
    const kind = kindOf(m);
    if (seen.has(kind)) continue;
    seen.add(kind);
    // The driver compiles one after another: a shader the picture needs at once must not queue behind many. Without
    // `queue`, the caller has waited for room itself, and goes through it in one go.
    while (queue && inFlight(s.gl) >= IN_FLIGHT) yield 'wait';
    const { children } = m;
    m.children = [];
    const before = s.gl.info?.programs?.length ?? 0;
    aside(s, () => s.gl.compile(m, s.camera, s.scene));
    for (let n = s.gl.info?.programs?.length ?? 0; n > before; n--) handed(s.gl);
    m.children = children;
    if (s.shadows) forget(s.gl, m);
    yield;
  }
}

/**
 * Compiling for shadows other than those drawn leaves each material with the shader for those shadows. A lit material
 * finds out at its next draw, from the lights, and takes the right one again; an unlit one is not asked (three.js looks
 * at the lights only for lit materials), and would be drawn with a shader for a look not yet shown, waiting for the
 * driver to finish it: 170 ms in one picture, measured when LOW was first chosen. So its next draw is made to pick its
 * shader afresh, which finds the one it had: no compiling, a lookup.
 */
function forget(gl: THREE.WebGLRenderer, m: Drawn): void {
  for (const mat of [m.material].flat())
    (gl.properties.get(mat) as { __version?: number }).__version = undefined;
}

interface Program {
  isReady?: () => boolean;
  getUniforms: () => unknown;
  getAttributes: () => unknown;
}
const asked = new WeakSet<object>();
/** Waits for the driver, then reads what the renderer wants to know about each shader. */
export function* linked(gl: THREE.WebGLRenderer): Work {
  const programs = () => (gl.info.programs ?? []) as unknown as Program[];
  while (programs().some((p) => p.isReady && !p.isReady())) yield 'wait';
  for (const p of programs()) {
    if (asked.has(p)) continue;
    asked.add(p);
    p.getUniforms();
    p.getAttributes();
    yield;
  }
}

const bytesOf = (g: THREE.BufferGeometry) =>
  Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, g.index?.array.byteLength ?? 0);

/** Bytes handed to the graphics card between two pictures. */
const LOAD = 1.5e6;
const MOST = 24;

/** Draws these meshes once where nobody sees it, a few between two pictures. This is what sends their data over. */
export function* upload(s: Stagehand, meshes: readonly Drawn[]): Work {
  const sent = new Set<THREE.BufferGeometry>();
  let load: Drawn[] = [];
  let bytes = 0;
  for (const m of meshes) {
    load.push(m);
    if (!sent.has(m.geometry)) bytes += bytesOf(m.geometry);
    sent.add(m.geometry);
    if (bytes < LOAD && load.length < MOST) continue;
    draw(s, load);
    load = [];
    bytes = 0;
    yield 'wait';
  }
  if (load.length) draw(s, load);
}

function draw(s: Stagehand, meshes: readonly Drawn[]): void {
  const { gl, scene } = s;
  const restore: (() => void)[] = [];
  const shown = new Set<THREE.Object3D>();
  for (const m of meshes) {
    const { mask } = m.layers;
    const culled = m.frustumCulled;
    m.layers.enable(LAYER);
    m.frustumCulled = false;
    restore.push(() => {
      m.layers.mask = mask;
      m.frustumCulled = culled;
    });
    for (let o: THREE.Object3D | null = m; o; o = o.parent) {
      if (shown.has(o)) break;
      shown.add(o);
      const at = o;
      if (!at.visible) {
        at.visible = true;
        restore.push(() => (at.visible = false));
      }
    }
  }
  // The lights decide on the shaders, so they have to be the same.
  scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Light)) return;
    const { mask } = o.layers;
    o.layers.enable(LAYER);
    restore.push(() => (o.layers.mask = mask));
  });
  const auto = scene.matrixWorldAutoUpdate;
  scene.matrixWorldAutoUpdate = false;
  gl.getViewport(viewport);
  gl.setViewport(0, 0, 1, 1);
  gl.shadowMap.needsUpdate = true;
  try {
    aside(s, () => gl.render(scene, inFront));
  } finally {
    gl.setViewport(viewport);
    scene.matrixWorldAutoUpdate = auto;
    // The shadows of everything else were not drawn just now.
    gl.shadowMap.needsUpdate = true;
    for (const f of restore.reverse()) f();
  }
}
