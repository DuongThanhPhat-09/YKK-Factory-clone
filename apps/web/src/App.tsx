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
