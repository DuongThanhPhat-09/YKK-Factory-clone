import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { LoaderCircle, TriangleAlert, X } from 'lucide-react';
import { Component, lazy, type ReactNode, Suspense, useEffect } from 'react';
import { useToasts } from './api';
import { Nav } from './components/Nav';
import { TopBar } from './components/TopBar';
import { TwinOverlay } from './components/TwinOverlay';
import { DEBUG } from './scene/debug/store';
import { connectLive, useLive } from './store/live';
import { useTraceLoader } from './store/trace';
import { type ModuleId, useUi } from './store/ui';

const Scene = lazy(() => import('./scene/Scene'));
const DebugPanel = import.meta.env.DEV ? lazy(() => import('./scene/debug/DebugPanel')) : null;
const MODULES: Partial<Record<ModuleId, React.LazyExoticComponent<() => React.JSX.Element>>> = {
  process: lazy(() => import('./modules/ProcessFlow')),
  machines: lazy(() => import('./modules/Machines')),
  batches: lazy(() => import('./modules/Batches')),
  stock: lazy(() => import('./modules/Stock')),
  events: lazy(() => import('./modules/Events')),
  logistics: lazy(() => import('./modules/Logistics')),
  warehouse: lazy(() => import('./modules/Warehouse')),
  dashboard: lazy(() => import('./modules/Dashboard')),
  flowstats: lazy(() => import('./modules/FlowDashboard')),
  bottlenecks: lazy(() => import('./modules/Bottlenecks')),
  alarms: lazy(() => import('./modules/Alarms')),
  maintenance: lazy(() => import('./modules/Maintenance')),
  insights: lazy(() => import('./modules/Insights')),
  lab: lazy(() => import('./modules/Lab')),
  layout: lazy(() => import('./modules/LayoutEditor')),
  settings: lazy(() => import('./modules/Settings')),
  about: lazy(() => import('./modules/About')),
};

class ErrorBoundary extends Component<{ children: ReactNode; label: string }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div>
          <TriangleAlert className="mx-auto mb-2 text-amber-400" />
          <p className="font-semibold">{this.props.label} failed to load</p>
          <p className="mb-3 max-w-md text-sm text-ink-2">{this.state.error.message}</p>
          <button
            className="rounded-md bg-panel-2 px-3 py-1.5 text-sm"
            onClick={() => this.setState({ error: null })}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
}

function Loading({ text }: { text: string }) {
  return (
    <div className="grid h-full place-items-center text-sm text-ink-2">
      <span className="flex items-center gap-2">
        <LoaderCircle size={18} className="animate-spin text-accent" /> {text}
      </span>
    </div>
  );
}

const TOAST = {
  info: 'border-line',
  ok: 'border-ok/50',
  warn: 'border-warn/60',
  critical: 'border-crit/70',
} as const;

function Toasts() {
  const { list, dismiss } = useToasts();
  // Never over the page's own controls: those are at the top of a page and at the bottom of the 3D view.
  const place = useUi((s) => (s.module === 'twin' ? 'top-14' : 'bottom-20 md:bottom-4'));
  return (
    <div
      className={`pointer-events-none fixed ${place} left-1/2 z-50 flex w-[26rem] max-w-[90vw] -translate-x-1/2 flex-col items-center gap-2`}
      role="status"
      aria-live="polite"
    >
      <AnimatePresence>
        {list.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            className={`pointer-events-auto flex max-w-full items-center gap-2.5 rounded-xl border bg-[#0d1525] px-3 py-2 shadow-2xl ${TOAST[t.kind]}`}
          >
            {(t.kind === 'critical' || t.kind === 'warn') && (
              <TriangleAlert
                size={16}
                aria-hidden
                className={`shrink-0 ${t.kind === 'critical' ? 'text-red-400' : 'text-amber-400'}`}
              />
            )}
            <div className="min-w-0 flex-1 text-xs">
              <div className="font-semibold">{t.title}</div>
              {t.text && <div className="text-ink-2">{t.text}</div>}
            </div>
            {t.action && (
              <button
                className="rounded bg-panel-2 px-2 py-1 text-xs font-semibold text-accent"
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button aria-label="Dismiss" onClick={() => dismiss(t.id)} className="text-ink-3 hover:text-ink">
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function App() {
  const module = useUi((s) => s.module);
  const ready = useLive((s) => s.live !== null);
  const lost = useLive((s) => s.connection === 'lost');
  useEffect(() => connectLive(), []);
  useTraceLoader();
  const Module = MODULES[module];
  const twin = module === 'twin';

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
                <Suspense fallback={<Loading text="Loading…" />}>
                  <Scene active={twin} />
                </Suspense>
              </ErrorBoundary>
              {ready && twin && <TwinOverlay />}
              {DebugPanel && DEBUG && ready && twin && (
                <Suspense fallback={null}>
                  <DebugPanel />
                </Suspense>
              )}
            </div>
            {Module && (
              <div className="absolute inset-0 bg-bg">
                <ErrorBoundary key={module} label="This page">
                  <Suspense fallback={<Loading text="Loading…" />}>
                    {ready ? <Module /> : <Loading text="Connecting…" />}
                  </Suspense>
                </ErrorBoundary>
              </div>
            )}
            {!ready && twin && (
              <div className="glass absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full px-4 py-1.5 text-xs text-ink-2">
                Connecting…
              </div>
            )}
            {lost && (
              <div
                className="absolute top-3 left-1/2 z-40 -translate-x-1/2 rounded-full border border-warn/50 bg-[#1b1608] px-4 py-1.5 text-xs text-amber-300"
                role="alert"
              >
                Reconnecting…
              </div>
            )}
          </main>
        </div>
        <Toasts />
      </div>
    </MotionConfig>
  );
}
