import { create } from 'zustand';
import { t } from '../i18n';
import { say } from './notice';
import { startingQuality, useUi } from './ui';

/**
 * Whether there is a 3D picture. A browser gives one out, refuses it, or takes it away again: when the process that
 * draws for all its tabs has crashed a few times, it refuses every page until it is started anew, however healthy the
 * graphics card is.
 *
 * starting → ready → lost → starting → …, and failed from any of them. Nothing leaves `failed` but `retry`, which
 * someone has to ask for.
 */
export type GraphicsPhase = 'starting' | 'ready' | 'lost' | 'failed';

/**
 * - unsupported: the browser has no WebGL 2 at all
 * - refused: it has, but gave none out
 * - blocked: it gives none to this page any more, until the page is loaded again, having taken them away from it before
 * - broken: it gave one out, with which the renderer could not be set up
 * - lost: it took it away while the picture was shown
 */
export type FailureKind = 'unsupported' | 'refused' | 'blocked' | 'broken' | 'lost';

export interface Failure {
  kind: FailureKind;
  /** What the browser or the renderer said, as it was said. */
  detail: string;
}

interface Graphics {
  phase: GraphicsPhase;
  /** Number of the canvas. Another one is another canvas. */
  canvas: number;
  failure: Failure | null;
  /** Tries in a row that came to nothing. */
  failures: number;
}

/** How long the browser is given to bring the picture back. After a crash it takes about a second. */
export const RESTORE_MS = 5000;
/** Taken away again within this time, the picture is not started by itself another time. */
export const CALM_MS = 120_000;

export const useGraphics = create<Graphics>(() => ({
  phase: 'starting',
  canvas: 0,
  failure: null,
  failures: 0,
}));

const now = () => performance.now();
let restartedAt = -Infinity;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Another canvas in the place of the one before. */
function start(): void {
  clearTimeout(timer);
  useUi.setState((s) => ({ drawnQuality: startingQuality(s.quality) }));
  useGraphics.setState((s) => ({ phase: 'starting', canvas: s.canvas + 1 }));
}

/** The first pictures have been drawn. */
export function drawn(): void {
  if (useGraphics.getState().phase === 'starting')
    useGraphics.setState({ phase: 'ready', failure: null, failures: 0 });
}

/** There is no picture, and there will be none until someone asks for it. */
export function failed(failure: Failure): void {
  clearTimeout(timer);
  if (useGraphics.getState().phase === 'failed') return;
  useGraphics.setState((s) => ({ phase: 'failed', failure, failures: s.failures + 1 }));
}

/** The browser has taken the picture away. It is given some time to bring it back. */
export function lost(): void {
  const { phase } = useGraphics.getState();
  if (phase === 'failed' || phase === 'lost') return;
  useGraphics.setState({ phase: 'lost' });
  const giveUp = () => {
    // Nothing is brought back while the page is not looked at.
    if (document.hidden) timer = setTimeout(giveUp, RESTORE_MS);
    else
      failed({ kind: 'lost', detail: 'The browser took the WebGL context away and did not bring it back.' });
  };
  timer = setTimeout(giveUp, RESTORE_MS);
}

/**
 * The browser has brought the picture back. Three.js uploads models again by itself, but not images it had drawn, such
 * as reflections, so the scene starts afresh. That happens by itself once: a picture that is taken away again soon is
 * likely to be what the graphics process crashes over, and a third crash would cost the browser WebGL altogether.
 */
export function restored(): void {
  if (useGraphics.getState().phase !== 'lost') return;
  if (now() - restartedAt < CALM_MS)
    return failed({ kind: 'lost', detail: 'The browser took the WebGL context away twice in a short time.' });
  restartedAt = now();
  // Drawn at HIGH, it goes on without the effects until they are chosen again. The saved choice stays as it is.
  const { quality } = useUi.getState();
  if (startingQuality(quality) !== quality) {
    useUi.setState({ quality: startingQuality(quality) });
    say(t('3D view restarted at medium quality'));
  }
  start();
}

/** Asked for by hand. One canvas for each time, and none while one is being started. */
export function retry(): void {
  if (useGraphics.getState().phase !== 'failed') return;
  start();
}

/** As when the page is opened. For tests. */
export function resetGraphics(): void {
  clearTimeout(timer);
  restartedAt = -Infinity;
  useGraphics.setState({ phase: 'starting', canvas: 0, failure: null, failures: 0 });
}
