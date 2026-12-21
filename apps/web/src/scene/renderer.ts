import * as THREE from 'three';
import { type Failure, failed, lost, restored } from '../store/graphics';

/** There is no renderer, and why. */
export class GraphicsError extends Error {
  constructor(
    readonly failure: Failure,
    cause?: unknown,
  ) {
    super(failure.detail, { cause });
    this.name = 'GraphicsError';
  }
}

export const TONE_MAPPING = THREE.ACESFilmicToneMapping;

/** What the scene is drawn with: rounded edges, and a stencil for the outline of a machine. */
const WANTED: WebGLContextAttributes = {
  alpha: true,
  depth: true,
  stencil: true,
  antialias: true,
  premultipliedAlpha: true,
  preserveDrawingBuffer: false,
  powerPreference: 'high-performance',
};
/** What every WebGL 2 has. The outline still works, edges are not rounded, and the card is the browser's choice. */
const MODEST: WebGLContextAttributes = { ...WANTED, antialias: false, powerPreference: 'default' };

/** The canvas that is shown. What happens to others, which have been left, does not matter any more. */
let current: EventTarget | null = null;

const release = (context: WebGL2RenderingContext) =>
  context.getExtension('WEBGL_lose_context')?.loseContext();

/** Asks the browser for a context: as it is wanted, and once more with less. */
function askFor(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  if (typeof WebGL2RenderingContext === 'undefined')
    throw new GraphicsError({ kind: 'unsupported', detail: 'This browser has no WebGL 2.' });
  let said = '';
  const listen = (e: Event) => (said = (e as WebGLContextEvent).statusMessage || said);
  canvas.addEventListener('webglcontextcreationerror', listen);
  try {
    const context = canvas.getContext('webgl2', WANTED) ?? canvas.getContext('webgl2', MODEST);
    if (context && !context.isContextLost()) return context;
    throw new GraphicsError({
      // Chromium: "Web page caused context loss and was blocked".
      kind: /was blocked/i.test(said) ? 'blocked' : 'refused',
      detail: said || 'The browser gave out no WebGL 2 context, and no reason.',
    });
  } finally {
    canvas.removeEventListener('webglcontextcreationerror', listen);
  }
}

/**
 * Makes the renderer of the canvas. Asking for the context here, rather than leaving it to three.js, tells what the
 * browser had to say, and leaves nothing behind when it does not work out: three.js throws with a context in hand when
 * it only gets one on its second try.
 */
export function createRenderer({ canvas }: { canvas: unknown }): THREE.WebGLRenderer {
  const el = canvas as HTMLCanvasElement;
  let context: WebGL2RenderingContext | null = null;
  try {
    context = askFor(el);
    const gl = new THREE.WebGLRenderer({ ...WANTED, canvas: el, context });
    gl.toneMapping = TONE_MAPPING;
    gl.toneMappingExposure = 1.05;
    // Asking for compiler messages makes the browser wait for the graphics driver.
    gl.debug.checkShaderErrors = import.meta.env.DEV;
    watch(el, gl, context);
    return gl;
  } catch (e) {
    if (context) release(context);
    const error =
      e instanceof GraphicsError
        ? e
        : new GraphicsError({ kind: 'broken', detail: e instanceof Error ? e.message : String(e) }, e);
    // The canvas goes at once, and with it whoever would have reported this.
    console.error('The 3D graphics could not be started:', error);
    failed(error.failure);
    throw error;
  }
}

/** Follows what the browser does to the context, for as long as the canvas is the one that is shown. */
function watch(canvas: HTMLCanvasElement, gl: THREE.WebGLRenderer, context: WebGL2RenderingContext): void {
  current = canvas;
  canvas.addEventListener('webglcontextlost', () => {
    if (current === canvas) lost();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    // Brought back for a canvas that has been left in the meantime: nobody would ever let go of it.
    if (current !== canvas) return release(context);
    // What three.js still holds belongs to the context before. Let go of with this one lost, it makes no complaints.
    gl.forceContextLoss();
    restored();
  });
  // Fiber ends with this when the canvas goes, which is not the browser taking anything away.
  const lose = gl.forceContextLoss;
  gl.forceContextLoss = () => {
    if (current === canvas) current = null;
    if (!context.isContextLost()) lose.call(gl);
  };
}
