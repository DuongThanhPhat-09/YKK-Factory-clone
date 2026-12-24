import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/Boundary';
import './index.css';
import { reloadWhenStale } from './reload';

/** Loaded after this file, so that a failure to load it can be shown. */
const App = lazy(() => import('./show/App').then((m) => ({ default: m.App })));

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
