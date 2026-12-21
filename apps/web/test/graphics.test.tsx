// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraphicsBoundary, GraphicsFailure } from '../src/scene/GraphicsFailure';
import { createRenderer, GraphicsError } from '../src/scene/renderer';
import * as G from '../src/store/graphics';
import { startingQuality, useUi } from '../src/store/ui';

/** Stands in for three's renderer, of which only what the app does with it matters here. */
const made = vi.hoisted(() => ({ list: [] as { context: FakeContext }[], fail: null as Error | null }));
vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    debug = {};
    context: FakeContext;
    constructor(p: { context: FakeContext }) {
      if (made.fail) throw made.fail;
      this.context = p.context;
      made.list.push(this);
    }
    forceContextLoss = () => this.context.lose();
  },
}));

class FakeContext {
  gone = false;
  constructor(readonly canvas: HTMLCanvasElement) {}
  isContextLost = () => this.gone;
  lose = () => {
    if (this.gone) throw new Error('INVALID_OPERATION: loseContext: context already lost');
    this.gone = true;
    this.canvas.dispatchEvent(new Event('webglcontextlost'));
  };
  back = () => {
    this.gone = false;
    this.canvas.dispatchEvent(new Event('webglcontextrestored'));
  };
  getExtension = () => ({ loseContext: this.lose });
}

/** Contexts the browser gave out, and what it was asked for. */
let given: FakeContext[];
let asked: WebGLContextAttributes[];
/** How many times it refuses, with what reason. */
let refusals: number;
let reason: string;
const alive = () => given.filter((c) => !c.gone).length;

function canvas(): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.getContext = ((_: string, attributes: WebGLContextAttributes) => {
    asked.push(attributes);
    if (refusals > 0) {
      refusals--;
      const e = Object.assign(new Event('webglcontextcreationerror'), { statusMessage: reason });
      el.dispatchEvent(e);
      return null;
    }
    const c = new FakeContext(el);
    given.push(c);
    return c;
  }) as never;
  return el;
}
const state = () => G.useGraphics.getState();
const tryIt = () => {
  try {
    return createRenderer({ canvas: canvas() });
  } catch (e) {
    return e;
  }
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('WebGL2RenderingContext', class {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  given = [];
  asked = [];
  refusals = 0;
  reason = '';
  made.list = [];
  made.fail = null;
  G.resetGraphics();
  useUi.setState({ quality: 'MEDIUM', drawnQuality: 'MEDIUM' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Getting a renderer', () => {
  it('asks once when the browser agrees', () => {
    const gl = tryIt() as THREE.WebGLRenderer;
    expect(asked).toHaveLength(1);
    expect(alive()).toBe(1);
    expect(gl.toneMapping).toBe(THREE.ACESFilmicToneMapping);
    expect(state().phase).toBe('starting');
    G.drawn();
    expect(state().phase).toBe('ready');
  });

  it('asks for less when it is refused, and is content with that', () => {
    refusals = 1;
    expect(tryIt()).not.toBeInstanceOf(Error);
    expect(asked.map((a) => a.antialias)).toEqual([true, false]);
    expect(asked[1]!.stencil).toBe(true);
    expect(alive()).toBe(1);
  });

  it('gives up after that, with the reason of the browser, here and in the console', () => {
    refusals = 99;
    reason = 'GPU process gone';
    expect(tryIt()).toBeInstanceOf(GraphicsError);
    expect(asked).toHaveLength(2);
    expect(state()).toMatchObject({
      phase: 'failed',
      failure: { kind: 'refused', detail: 'GPU process gone' },
    });
    expect(console.error).toHaveBeenCalledOnce();
  });

  it('knows when only loading the page again can help', () => {
    refusals = 99;
    reason = 'Web page caused context loss and was blocked';
    tryIt();
    expect(state().failure?.kind).toBe('blocked');
  });

  it('asks for nothing where there is no WebGL 2', () => {
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    tryIt();
    expect(asked).toHaveLength(0);
    expect(state().failure?.kind).toBe('unsupported');
  });

  it('lets go of the context when the renderer cannot be set up with it', () => {
    made.fail = new Error('no such precision');
    const e = tryIt() as GraphicsError;
    expect(given).toHaveLength(1);
    expect(alive()).toBe(0);
    expect(state().failure).toEqual({ kind: 'broken', detail: 'no such precision' });
    expect(e.cause).toBe(made.fail);
  });
});

describe('Losing the picture', () => {
  const shown = () => {
    tryIt();
    G.drawn();
    return given.at(-1)!;
  };

  it('starts afresh on another canvas once the browser has brought it back', () => {
    const c = shown();
    c.lose();
    expect(state()).toMatchObject({ phase: 'lost', canvas: 0 });
    vi.advanceTimersByTime(1000);
    c.back();
    expect(state()).toMatchObject({ phase: 'starting', canvas: 1 });
    // The one before is not kept beside the new one.
    expect(alive()).toBe(0);
    shown();
    expect(alive()).toBe(1);
    vi.advanceTimersByTime(G.RESTORE_MS * 2);
    expect(state().phase).toBe('ready');
  });

  it('says so when it is not brought back, and does not try by itself', () => {
    shown().lose();
    vi.advanceTimersByTime(G.RESTORE_MS - 1);
    expect(state().phase).toBe('lost');
    vi.advanceTimersByTime(1);
    expect(state()).toMatchObject({ phase: 'failed', failure: { kind: 'lost' } });
    vi.advanceTimersByTime(3_600_000);
    expect(state()).toMatchObject({ phase: 'failed', canvas: 0 });
  });

  it('waits for a page that is not looked at', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const c = shown();
    c.lose();
    vi.advanceTimersByTime(G.RESTORE_MS * 5);
    expect(state().phase).toBe('lost');
    hidden.mockReturnValue(false);
    c.back();
    expect(state().phase).toBe('starting');
  });

  it('starts by itself once, not time after time', () => {
    for (const phase of ['starting', 'failed']) {
      const c = shown();
      c.lose();
      c.back();
      expect(state().phase).toBe(phase);
      expect(alive()).toBe(0);
    }
    G.retry();
    const c = shown();
    vi.advanceTimersByTime(G.CALM_MS);
    c.lose();
    c.back();
    expect(state().phase).toBe('starting');
  });

  it('lets go of a context brought back for a canvas that has been left', () => {
    const gl = tryIt() as THREE.WebGLRenderer;
    const c = given[0]!;
    c.lose();
    vi.advanceTimersByTime(G.RESTORE_MS);
    // As fiber does when the canvas goes: it must not complain about a context that is lost already.
    expect(() => gl.forceContextLoss()).not.toThrow();
    c.back();
    expect(alive()).toBe(0);
    expect(state().phase).toBe('failed');
  });

  it('does not take the canvas going for the browser taking it away', () => {
    const gl = tryIt() as THREE.WebGLRenderer;
    G.drawn();
    gl.forceContextLoss();
    expect(alive()).toBe(0);
    expect(state().phase).toBe('ready');
  });

  it('goes on without the effects, and leaves the saved choice alone', () => {
    useUi.getState().setQuality('HIGH');
    const c = shown();
    c.lose();
    c.back();
    expect(useUi.getState()).toMatchObject({ quality: 'MEDIUM', drawnQuality: 'MEDIUM' });
    expect(localStorage.getItem('twin.quality')).toBe('HIGH');
    localStorage.clear();
  });
});

describe('Starting', () => {
  it('leaves the effects of HIGH for after the first pictures', () => {
    expect((['LOW', 'MEDIUM', 'HIGH'] as const).map(startingQuality)).toEqual(['LOW', 'MEDIUM', 'MEDIUM']);
    useUi.setState({ quality: 'HIGH', drawnQuality: 'HIGH' });
    G.failed({ kind: 'refused', detail: '' });
    G.retry();
    expect(useUi.getState()).toMatchObject({ quality: 'HIGH', drawnQuality: 'MEDIUM' });
  });
});

describe('The way back', () => {
  let root: Root;
  let host: HTMLElement;
  const render = (e: React.ReactNode) => act(() => root.render(e));
  const button = () => host.querySelector('button')!;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('says what can be done, and shows what the browser said', () => {
    G.failed({ kind: 'refused', detail: 'GL_RENDERER = Disabled' });
    render(<GraphicsFailure />);
    const text = host.textContent!;
    for (const part of ['acceleration may be unavailable', 'open it again', 'edge://gpu', 'another browser'])
      expect(text).toContain(part);
    expect(host.querySelector('details')!.textContent).toContain('GL_RENDERER = Disabled');
    expect(button().textContent).toBe('Retry');
  });

  it('says to reload the page only when that can help', () => {
    G.failed({ kind: 'blocked', detail: '' });
    render(<GraphicsFailure />);
    expect(host.querySelector('li')!.textContent).toBe('Reload this page.');
    act(() => G.useGraphics.setState({ failure: { kind: 'refused', detail: '' } }));
    expect(host.textContent).not.toContain('Reload');
  });

  it('makes one canvas for any number of clicks', () => {
    G.failed({ kind: 'refused', detail: '' });
    render(<GraphicsFailure />);
    act(() => {
      for (let i = 0; i < 10; i++) button().click();
    });
    expect(state()).toMatchObject({ phase: 'starting', canvas: 1 });
  });

  it('counts the tries, until one works', () => {
    render(<GraphicsFailure />);
    refusals = 6;
    act(() => {
      for (let i = 0; i < 3; i++) {
        tryIt();
        if (i < 2) G.retry();
      }
    });
    expect(host.textContent).toContain('Tried 3 times');
    expect(given).toHaveLength(0);
    G.retry();
    tryIt();
    G.drawn();
    expect(state()).toMatchObject({ phase: 'ready', failures: 0, failure: null });
    expect(alive()).toBe(1);
  });

  it('does not take a fault of the scene for one of the graphics', () => {
    const Broken = () => {
      throw new Error('a fault of the app');
    };
    expect(() =>
      render(
        <GraphicsBoundary>
          <Broken />
        </GraphicsBoundary>,
      ),
    ).toThrow('a fault of the app');
    expect(host.textContent).not.toContain('not available');
  });
});
