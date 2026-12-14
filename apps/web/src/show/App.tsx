import { MotionConfig } from 'framer-motion';
import { lazy, Suspense, useEffect } from 'react';
import { ErrorBoundary, Loading } from '../components/Boundary';
import { DEBUG } from '../scene/debug/store';
import { startSimulation, useLink } from '../sim/link';
import { useLive } from '../store/live';
import { type ModuleId, useUi } from '../store/ui';
import { Nav } from './Nav';
import { Overlay } from './Overlay';
import { TopBar } from './TopBar';

const Scene = lazy(() => import('../scene/Scene'));
const DebugPanel = import.meta.env.DEV ? lazy(() => import('../scene/debug/DebugPanel')) : null;
const SHEETS: Partial<Record<ModuleId, React.LazyExoticComponent<() => React.JSX.Element>>> = {
  process: lazy(() => import('./Processes')),
  warehouse: lazy(() => import('./Warehouse')),
  settings: lazy(() => import('./Settings')),
};

/**
 * The factory as a miniature to look at. The simulation runs in this browser (see sim/worker): there is no server to
 * reach and no database to set up.
 */
export function App() {
  const module = useUi((s) => s.module);
  const ready = useLive((s) => s.live !== null);
  const error = useLink((s) => s.error);
  useEffect(() => startSimulation(), []);
  const Page = SHEETS[module];
  const twin = !Page;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-full flex-col">
        <TopBar />
        <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
          <Nav />
          <main className="relative min-h-0 min-w-0 flex-1">
            {/* The 3D scene stays mounted, so returning to it is instant. It stops rendering while hidden. */}
            <div className="absolute inset-0" style={{ visibility: twin ? 'visible' : 'hidden' }}>
              <ErrorBoundary label="The 3D view">
                <Suspense fallback={<Loading text="Building the factory…" />}>
                  <Scene active={twin} />
                </Suspense>
              </ErrorBoundary>
              {ready && twin && <Overlay />}
              {DebugPanel && DEBUG && ready && twin && (
                <Suspense fallback={null}>
                  <DebugPanel />
                </Suspense>
              )}
            </div>
            {Page && (
              <div className="absolute inset-0 bg-bg">
                <ErrorBoundary key={module} label="This page">
                  <Suspense fallback={<Loading text="Loading…" />}>
                    {ready ? <Page /> : <Loading text="Starting the machines…" />}
                  </Suspense>
                </ErrorBoundary>
              </div>
            )}
            {!ready && !error && twin && (
              <div className="glass absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs text-ink-2">
                Starting the machines…
              </div>
            )}
            {error && (
              <div
                className="absolute top-3 left-1/2 z-40 max-w-[90%] -translate-x-1/2 rounded-full border border-warn/50 bg-[#1b1608] px-4 py-1.5 text-xs text-amber-300"
                role="alert"
              >
                The simulation has stopped. Reload the page to start it again.
              </div>
            )}
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}
