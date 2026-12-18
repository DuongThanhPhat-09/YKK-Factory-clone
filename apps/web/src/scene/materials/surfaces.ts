import * as THREE from 'three';

/**
 * Materials shared by the whole scene. Colour lives in vertex attributes, so one material serves every part
 * with the same surface, and parts can be merged into very few draw calls.
 */
export type Surface =
  | 'paint'
  | 'metal'
  | 'dark'
  | 'fabric'
  /** Corrugated board of cartons and dividers. */
  | 'cardboard'
  /** Moulded covers, bins, housings and helmets. */
  | 'plastic'
  /** Tyres, rollers, gloves, soles and seals. */
  | 'rubber'
  /** Hot-dip galvanised racking, trays and guards. */
  | 'galvanized'
  /** Pallets and benches. */
  | 'wood'
  /** People's faces and necks. */
  | 'skin'
  /** Any of the ten above, told apart by the `aKind` vertex attribute, so that they are drawn in one call. */
  | 'solid'
  | 'glass'
  | 'glow'
  /** Building glazing: dark and reflective by day, lit at night. */
  | 'window'
  /** Glazing seen from inside: bright by day, dark at night. */
  | 'daylight'
  /** Wire mesh and grating. uv is in metres. */
  | 'mesh'
  /** Moving webs. uv.x is length in metres; the `aScroll` instance attribute moves them. */
  | 'tape'
  | 'chain'
  | 'chainMetal'
  | 'belt';

/**
 * Web speed in metres per second at normal machine pace. Tape and chain run at one speed through every line, and the
 * rollers that carry them turn to match (see rollerSpeed).
 */
export const WEB_SPEED = { tape: 0.3, chain: 0.3, chainMetal: 0.3, belt: 0.5 } as const;
export type WebSurface = keyof typeof WEB_SPEED;
export const isWeb = (s: Surface): s is WebSurface => s in WEB_SPEED;

/** Live values read by the shaders below. */
export const uniforms = {
  /** 0 by day, 1 at night. */
  uNight: { value: 0 },
  /** 0 turns off surface variation (LOW preset). */
  uDetail: { value: 1 },
  /**
   * The ceiling lamps of the floor being looked at, for the pools of light they leave at night: x and z of the first
   * row's corner, then the distance between lamps along x and z (see Shell, overheadParts).
   */
  uLamps: { value: new THREE.Vector4(0, 0, 1, 1) },
  /**
   * Height of that floor, how much the pools show (0 by day and outside, 1 at night inside), and how much daylight
   * falls in through its windows (1 by day inside).
   */
  uLampsOn: { value: new THREE.Vector3(0, 0, 0) },
};

/** Lamps in rows of four across a building, one row per bay (as in Shell, overheadParts). */
export function lampGrid(
  center: readonly [number, number],
  width: number,
  depth: number,
): THREE.Vector4Tuple {
  const bays = Math.max(3, Math.round(width / 8));
  return [center[0] - width / 2 + 0.4, center[1] - depth / 2, (width - 0.8) / bays, depth / 4];
}

/**
 * Light under the nearest ceiling lamp, as a share: about .55 between lamps and 1.45 right below one. Only on the floor
 * being looked at and within a storey of it; everywhere else, and by day, it is 1.
 */
const POOL = /* glsl */ `
  float lampPool(vec3 w){
    if (uLampsOn.y < .01) return 1.;
    vec2 cell = fract((w.xz - uLamps.xy) / uLamps.zw) - .5;
    vec2 d = cell * uLamps.zw;
    float under = exp(-dot(d, d) / 9.5);
    float storey = 1. - smoothstep(4.5, 6.5, abs(w.y - uLampsOn.x - 2.5));
    return mix(1., .55 + under * .9, uLampsOn.y * storey);
  }`;

/**
 * Daylight on everything else indoors, by day, on the floor being looked at: what faces the sunny wall is lit warm, what
 * faces the shaded one cool, the more the nearer it is to it, and what faces up a little from both. A share of its own
 * colour, as the light from the windows comes back off the floor and walls. No light and no texture.
 */
const FILL = /* glsl */ `
  vec3 windowFill(vec3 w){
    if (uLampsOn.z < .01) return vec3(0.);
    float h = w.y - uLampsOn.x;
    float storey = smoothstep(-.6, -.1, h) * (1. - smoothstep(6.5, 7.5, h));
    if (storey <= 0.) return vec3(0.);
    #ifdef FLAT_SHADED
      vec3 wn = normalize(cross(dFdx(w), dFdy(w)));
    #else
      vec3 wn = normalize((vec4(vNormal, 0.) * viewMatrix).xyz);
    #endif
    float from = max(uLamps.y + 4. * uLamps.w - w.z, 0.);
    float shaded = max(w.z - uLamps.y, 0.);
    // Light from a side window reaches about twice as far into a hall as the window's head is high.
    vec3 fill = clamp(wn.z, 0., 1.) * exp(-from * .075) * vec3(.56, .47, .32)
      + clamp(-wn.z, 0., 1.) * exp(-shaded * .085) * vec3(.3, .35, .43)
      + clamp(wn.y, 0., 1.) * (exp(-from * .08) * vec3(.1, .09, .07) + exp(-shaded * .1) * vec3(.05, .06, .07));
    return fill * storey * uLampsOn.z;
  }`;

const NOISE = /* glsl */ `
  float tHash(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float tNoise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
    return mix(mix(mix(tHash(i),tHash(i+vec3(1,0,0)),f.x),mix(tHash(i+vec3(0,1,0)),tHash(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(tHash(i+vec3(0,0,1)),tHash(i+vec3(1,0,1)),f.x),mix(tHash(i+vec3(0,1,1)),tHash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }`;

export interface Patch {
  key: string;
  vertexHead?: string;
  vertexBody?: string;
  fragmentHead?: string;
  /** Runs once diffuseColor is known. */
  color?: string;
  /** Runs once roughnessFactor and metalnessFactor are known. */
  rough?: string;
  emissive?: string;
  /** Not lit by the lamps (glow, glazing seen from inside). */
  unlit?: boolean;
  /** Has daylight from the windows of its own (the floor), instead of the fill every lit surface gets. */
  ownDaylight?: boolean;
}

/** Extends a standard material while keeping three.js lighting, shadows and instancing. */
export function patch<T extends THREE.Material>(m: T, p: Patch): T {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const fill = !p.unlit && !p.ownDaylight && s.fragmentShader.includes('#include <normal_pars_fragment>');
    s.vertexShader = `varying vec3 vObj; varying vec3 vWorld;\n${p.vertexHead ?? ''}\n${s.vertexShader}`
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
       vObj = position;
       #ifdef USE_INSTANCING
         vObj += instanceMatrix[3].xyz * .37;
       #endif
       ${p.vertexBody ?? ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
       vec4 wp = vec4(transformed, 1.);
       #ifdef USE_BATCHING
         wp = batchingMatrix * wp;
       #endif
       #ifdef USE_INSTANCING
         wp = instanceMatrix * wp;
       #endif
       vWorld = (modelMatrix * wp).xyz;`,
      );
    s.fragmentShader =
      `varying vec3 vObj; varying vec3 vWorld; uniform float uNight; uniform float uDetail; uniform vec4 uLamps; uniform vec3 uLampsOn;\n${NOISE}\n${POOL}\n${p.fragmentHead ?? ''}\n${s.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n${p.color ?? ''}\n${p.unlit ? '' : `diffuseColor.rgb *= lampPool(vWorld)${fill ? ' * (1. + windowFill(vWorld))' : ''};`}`,
        )
        // After the normal's declaration, which the fill reads.
        .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>\n${fill ? FILL : ''}`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${p.rough ?? ''}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${p.emissive ?? ''}`);
  };
  m.customProgramCacheKey = () => p.key;
  // Kept so that a clone can be patched again: three.js does not copy shader hooks.
  m.userData['patch'] = p;
  return m;
}

/**
 * Surfaces that differ only in these numbers and in the fine pattern of their face. `scale` is the size of broad
 * unevenness in tone (per metre), `tint` how much it changes the colour and `wear` the roughness; `pattern` is the
 * fine grain drawn on top, faded out wherever it would be smaller than a pixel. Roughness stays well above that of a
 * mirror: these are working surfaces, seen under a roof full of lamps.
 */
const SOLID = {
  paint: { roughness: 0.5, metalness: 0.06, scale: 1.7, tint: 0.08, wear: 0.2, pattern: 'peel' },
  metal: { roughness: 0.4, metalness: 0.8, scale: 2.2, tint: 0.07, wear: 0.22, pattern: 'brushed' },
  dark: { roughness: 0.72, metalness: 0.18, scale: 3, tint: 0.14, wear: 0.16, pattern: 'peel' },
  fabric: { roughness: 0.95, metalness: 0, scale: 6, tint: 0.1, wear: 0, pattern: 'weave' },
  cardboard: { roughness: 0.92, metalness: 0, scale: 4, tint: 0.12, wear: 0.06, pattern: 'fibre' },
  plastic: { roughness: 0.52, metalness: 0, scale: 2.5, tint: 0.05, wear: 0.12, pattern: 'peel' },
  rubber: { roughness: 0.86, metalness: 0, scale: 5, tint: 0.08, wear: 0.08, pattern: 'grain' },
  galvanized: { roughness: 0.46, metalness: 0.72, scale: 1.4, tint: 0.06, wear: 0.16, pattern: 'spangle' },
  wood: { roughness: 0.82, metalness: 0, scale: 3, tint: 0.18, wear: 0.1, pattern: 'grain' },
  skin: { roughness: 0.6, metalness: 0, scale: 9, tint: 0.06, wear: 0.08, pattern: 'none' },
} as const;
export type Solid = keyof typeof SOLID;
export const SOLIDS = Object.keys(SOLID) as Solid[];
/** Value of `aKind` for a surface that can be drawn as part of a solid one, or -1. */
export const solidKind = (s: Surface): number => SOLIDS.indexOf(s as Solid);
/** Roughness and metalness of a solid surface before its grain, for tests and tools. */
export const solidLook = (s: Solid) => ({ roughness: SOLID[s].roughness, metalness: SOLID[s].metalness });

const PATTERNS = ['none', 'peel', 'brushed', 'weave', 'fibre', 'grain', 'spangle'] as const;
const patternOf = (k: Solid) => PATTERNS.indexOf(SOLID[k].pattern);

/**
 * The fine grain of each pattern, from the point on the part and the size of a pixel there. It gives a change in
 * tone (around 0) and in roughness.
 */
const GRAIN = /* glsl */ `
  // How far each pattern can be seen: beyond this size of a pixel (in metres) it is gone, and is not worked out.
  const float SEEN[7] = float[7](0., .012, .006, .0033, .011, .02, .045);
  vec2 grainOf(int pattern, vec3 q, float px){
    float k = 1. - px / max(SEEN[pattern], 1e-6);
    if (pattern == 0 || k <= 0.) return vec2(0.);
    float g = 0., r = 0.;
    if (pattern == 1) {
      // orange peel of sprayed paint and moulded plastic: only the sheen changes
      r = (tNoise(q * 70.) - .5) * .16 * k;
    } else if (pattern == 2) {
      // brushing: fine lines along the part, a little rougher across them
      float lines = tNoise(q * vec3(1.5, 160., 160.)) + tNoise(q * vec3(160., 1.5, 160.)) * .5;
      g = (lines - .75) * .05 * k;
      r = (lines - .75) * .16 * k;
    } else if (pattern == 3) {
      // plain weave: threads over and under, then the yarn's own unevenness
      vec3 t = sin(q * 1100.);
      float weave = (t.x * t.y + t.y * t.z + t.z * t.x) / 3.;
      g = weave * .12 * k + (tNoise(q * vec3(9., 140., 9.)) - .5) * .08 * k;
      r = -weave * .05 * k;
    } else if (pattern == 4) {
      // board: specks of fibre and faint flutes
      g = ((tNoise(q * 260.) - .5) * .16 + (tNoise(q * vec3(30., 4., 30.)) - .5) * .1) * k;
      r = g * .5;
    } else if (pattern == 5) {
      // wood and rubber: streaks
      g = (tNoise(q * vec3(2., 40., 40.)) - .5) * .24 * k;
      r = g * .4;
    } else if (pattern == 6) {
      // galvanising: crystals of zinc, each with its own sheen
      float c = tHash(floor(q * 22.)) - .5;
      g = c * .14 * k;
      r = c * .22 * k;
    }
    return vec2(g, r);
  }`;

const perKind = (f: (k: (typeof SOLID)[Solid], name: Solid) => number[]) =>
  SOLIDS.map(
    (k) =>
      `vec4(${f(SOLID[k], k)
        .map((v) => v.toFixed(3))
        .join()})`,
  ).join();

/** Uneven wear and the grain of the surface, without textures; for one kind of surface or, from `aKind`, any of them. */
const surfaceOf = (key: string, kind: string): Patch => ({
  key,
  vertexHead: kind === 'vKind' ? 'attribute float aKind; varying float vKind;' : undefined,
  // Stored as a byte that the graphics card reads as a share of 255 (see compact.ts).
  vertexBody: kind === 'vKind' ? 'vKind = aKind * 255.;' : undefined,
  fragmentHead: `${kind === 'vKind' ? 'varying float vKind;' : ''}
    const vec4 WEAR[${SOLIDS.length}] = vec4[${SOLIDS.length}](${perKind((k, n) => [k.scale, k.tint, k.wear, patternOf(n)])});
    const vec4 BASE[${SOLIDS.length}] = vec4[${SOLIDS.length}](${perKind((k) => [k.roughness, k.metalness, 0, 0])});
    ${GRAIN}`,
  color: `
    int kind = clamp(int(${kind} + .5), 0, ${SOLIDS.length - 1});
    vec4 wear = WEAR[kind];
    float tn = .5;
    vec2 grain = vec2(0.);
    if (uDetail > .5) {
      tn = tNoise(vObj * wear.x);
      grain = grainOf(int(wear.w + .5), vObj, length(fwidth(vObj)));
    }
    diffuseColor.rgb *= 1. + (tn - .5) * wear.y + grain.x;`,
  rough: `roughnessFactor = clamp(BASE[kind].x + (tn - .5) * wear.z + grain.y, .12, 1.); metalnessFactor = BASE[kind].y;`,
});
const wornAny = surfaceOf('solid', 'vKind');

const std = (o: THREE.MeshStandardMaterialParameters) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, ...o });

const WEB_VERTEX = {
  vertexHead: 'attribute float aScroll; varying vec2 vWeb;',
};
const web = (key: WebSurface, color: string, rough = ''): Patch => ({
  key: `web-${key}`,
  ...WEB_VERTEX,
  vertexBody: `vWeb = vec2(uv.x - aScroll * ${WEB_SPEED[key].toFixed(2)}, uv.y);`,
  fragmentHead: 'varying vec2 vWeb;',
  color: `float fw = max(fwidth(vWeb.x), 1e-4);\n${color}`,
  rough,
});
/** 1 inside a repeating band, fading out before it would alias. */
const band = (period: number, from: number, to: number) =>
  `(step(${from.toFixed(3)}, fract(vWeb.x / ${period.toFixed(3)})) * step(fract(vWeb.x / ${period.toFixed(3)}), ${to.toFixed(3)}) * clamp(1.4 - fw * 2.5 / ${period.toFixed(3)}, 0., 1.))`;

const TEETH = `
  float lane = smoothstep(.36, .40, vWeb.y) * (1. - smoothstep(.60, .64, vWeb.y));
  float tooth = lane * mix(.75, step(.42, fract(vWeb.x / .05)), clamp(1.4 - fw * 2.5 / .05, 0., 1.));
  diffuseColor.rgb *= 1. - .22 * ${band(0.4, 0, 0.06)} * (1. - lane);`;

const solid = (k: Solid) =>
  patch(
    std({ roughness: SOLID[k].roughness, metalness: SOLID[k].metalness }),
    surfaceOf(k, `${solidKind(k)}.`),
  );

const solids = {} as Record<Solid, THREE.Material>;
for (const k of SOLIDS) solids[k] = solid(k);

export const MATERIALS: Record<Surface, THREE.Material> = {
  ...solids,
  solid: patch(std({}), wornAny),
  glass: std({ roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.18, depthWrite: false }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  window: patch(std({ roughness: 0.1, metalness: 0.55 }), {
    key: 'window',
    unlit: true,
    // The vertex colour is the lit colour of the pane; by day all panes are dark glass.
    color:
      'vec3 pane = diffuseColor.rgb; diffuseColor.rgb = mix(vec3(.07,.11,.15), vec3(.05,.06,.07), uNight);',
    emissive: 'totalEmissiveRadiance += pane * (.06 + uNight * 1.1);',
  }),
  daylight: patch(new THREE.MeshBasicMaterial({ vertexColors: true }), {
    key: 'daylight',
    unlit: true,
    color: 'diffuseColor.rgb *= mix(1., .05, uNight);',
  }),
  mesh: patch(
    std({ roughness: 0.5, metalness: 0.4, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    {
      key: 'mesh',
      vertexHead: 'varying vec2 vWeb;',
      vertexBody: 'vWeb = uv;',
      fragmentHead: 'varying vec2 vWeb;',
      color: `
        vec2 g = vWeb / .075, f2 = max(fwidth(g), vec2(1e-4));
        vec2 edge = 1. - smoothstep(vec2(.06), vec2(.06) + f2 * 1.5, min(fract(g), 1. - fract(g)));
        float wires = max(edge.x, edge.y);
        diffuseColor.a = mix(wires, .24, clamp(max(f2.x, f2.y) * 1.6, 0., 1.));`,
    },
  ),
  tape: patch(
    std({ roughness: 0.92, side: THREE.DoubleSide }),
    web(
      'tape',
      // Woven narrow fabric: weft picks across, warp ends along, a firmer selvedge at both edges, and a faint mark
      // now and then so that its movement can be seen.
      `float fy = max(fwidth(vWeb.y), 1e-4);
       float picks = sin(vWeb.x * 1400.), ends = sin(vWeb.y * 150.);
       float weave = picks * ends * clamp(1. - fw * 420., 0., 1.) * clamp(1. - fy * 40., 0., 1.);
       float rib = .5 + .5 * sin(vWeb.x * 420.);
       diffuseColor.rgb *= 1. + .09 * weave - .06 * rib * clamp(1. - fw * 140., 0., 1.);
       diffuseColor.rgb *= 1. - .08 * (1. - smoothstep(.04, .07, min(vWeb.y, 1. - vWeb.y)));
       diffuseColor.rgb *= 1. - .14 * ${band(0.45, 0, 0.05)};`,
      'roughnessFactor = clamp(roughnessFactor - .05 * weave, .6, 1.);',
    ),
  ),
  chain: patch(
    std({ roughness: 0.7, side: THREE.DoubleSide }),
    web('chain', `${TEETH}\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.89,.92), tooth);`),
  ),
  chainMetal: patch(
    std({ roughness: 0.7, side: THREE.DoubleSide }),
    web(
      'chainMetal',
      `${TEETH}\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80,.58,.28), tooth);`,
      'roughnessFactor = mix(roughnessFactor, .3, tooth); metalnessFactor = mix(metalnessFactor, .9, tooth);',
    ),
  ),
  belt: patch(
    std({ roughness: 0.82, metalness: 0.05, side: THREE.DoubleSide }),
    web('belt', `diffuseColor.rgb *= 1. + .55 * ${band(0.5, 0, 0.06)} - .12 * ${band(0.125, 0, 0.18)};`),
  ),
};

/**
 * Daylight that falls in through the windows onto the floor, as a share of light added. Through the sunny long wall it
 * comes as warm patches slanting away from the wall; through the shaded one opposite, the one in sight from the usual
 * views, as cooler, softer glows of sky light that fade sooner; and both walls lift the floor a little near them, so the
 * middle of a deep floor is the dimmest part, as it is by day. The windows are in the middle of each bay, as are the
 * lamps (see Shell), so the lamp grid says where they are. No lamp and no texture: a few lines in the floor's shader.
 */
const WINDOW_LIGHT = /* glsl */ `
  vec3 windowLight(vec3 w){
    if (uLampsOn.z < .01) return vec3(0.);
    float storey = 1. - smoothstep(.3, 1., abs(w.y - uLampsOn.x));
    if (storey <= 0.) return vec3(0.);
    float bay = uLamps.z;
    float sunny = uLamps.y + 4. * uLamps.w;
    float from = sunny - w.z;
    float shaded = w.z - uLamps.y;
    // The sun shines in from the sunny side and a little from -x (see Lighting): the further a patch falls from the
    // wall, the further along +x it is, so the patches slant. Their edges blur with the distance light travels.
    float x = (fract((w.x - from * .69 - uLamps.x) / bay) - .5) * bay;
    float soft = .03 * bay + from * .06;
    float sun = (1. - smoothstep(bay * .33 - soft, bay * .33 + soft, abs(x)))
      * smoothstep(.8, 2.2, from) * (1. - smoothstep(4.5, 7.5, from));
    // Four panes to a row and two rows (see Shell): the bars between them leave softer lines of shade in the patch.
    float pane = bay * .66 / 4.;
    float bars = smoothstep(.03, .1 + from * .03, min(abs(x), abs(abs(x) - pane)))
      * smoothstep(.06, .2 + from * .03, abs(from - 3.6));
    sun *= .45 + .55 * bars;
    // Sky light comes in at a steeper slant than the sun, so it reaches less far, and spreads as it goes.
    float sky = (1. - smoothstep(bay * (.22 + shaded * .012), bay * (.44 + shaded * .012),
        abs(fract((w.x - uLamps.x) / bay) - .5) * bay))
      * smoothstep(.3, 1.2, shaded) * (1. - smoothstep(2.5, 8., shaded));
    float spill = exp(-min(from, shaded) * .12);
    return (sun * vec3(1.05, .92, .64) + sky * vec3(.66, .74, .88) + spill * vec3(.3, .31, .32)) * storey * uLampsOn.z;
  }`;

/**
 * Painted epoxy floor (its markings come from its picture): the sheen changes over broad patches and is duller where
 * feet and wheels go, and lamps leave pools of light on it at night.
 */
export const FLOOR_PATCH: Patch = {
  key: 'floor',
  ownDaylight: true,
  fragmentHead: WINDOW_LIGHT,
  color: `
    float sheen = .5, scuff = 0.;
    if (uDetail > .5) {
      sheen = tNoise(vObj * .45);
      // Scuffs only show up close; further out they are not worked out.
      float near = 1. - length(fwidth(vObj)) * 60.;
      if (near > 0.) scuff = (tNoise(vObj * 40.) - .5) * near;
    }
    diffuseColor.rgb *= 1. + (sheen - .5) * .08 + scuff * .05;
    diffuseColor.rgb *= 1. + windowLight(vWorld);`,
  rough: 'roughnessFactor = clamp(roughnessFactor + (sheen - .5) * .3 + scuff * .1, .22, .9);',
};

const NO_SHADOW: Surface[] = ['glass', 'glow', 'mesh', 'window', 'daylight'];
export const castsShadow = (s: Surface) => !NO_SHADOW.includes(s);

/** Independent copy of a surface material, for parts that fade on their own. */
export function cloneSurface(s: Surface): THREE.Material {
  const m = MATERIALS[s].clone();
  const p = MATERIALS[s].userData['patch'] as Patch | undefined;
  return p ? patch(m, p) : m;
}
