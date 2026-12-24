import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/Boundary';
import './index.css';
import { reloadWhenStale } from './reload';

/**
 * The visual simulation, which needs nothing but this page. In the mode "server" it is the app as it was before V4.0: the
 * management pages, fed by apps/server. See "Going back" in docs/GUIDE.md.
 */
const App = lazy(
  import.meta.env.MODE === 'server'
    ? () => import('./App').then((m) => ({ default: m.App }))
    : () => import('./show/App').then((m) => ({ default: m.App })),
);

reloadWhenStale();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="The simulation">
      <Suspense>
        <App />
      </Suspense>
    </ErrorBoundary>
  </StrictMode>,
);
