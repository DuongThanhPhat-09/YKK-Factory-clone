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
