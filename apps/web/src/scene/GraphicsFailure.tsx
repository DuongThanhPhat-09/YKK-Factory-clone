import { LoaderCircle, MonitorX } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { type FailureKind, retry, useGraphics } from '../store/graphics';
import { useT } from '../i18n';
import { GraphicsError } from './renderer';

const WHAT: Record<FailureKind, string> = {
  unsupported: 'This browser cannot show 3D graphics (WebGL 2).',
  refused: 'The browser did not start the 3D graphics. Graphics acceleration may be unavailable.',
  blocked: 'The browser blocks 3D graphics on this page since they stopped working.',
  broken: 'The 3D graphics could not be set up. Graphics acceleration may be unavailable.',
  lost: 'The browser stopped the 3D graphics. Graphics acceleration may be unavailable.',
};

/** In the place of the 3D view when there is none. It stays until someone asks for another try. */
export function GraphicsFailure() {
  const t = useT();
  const failure = useGraphics((s) => s.failure);
  const failures = useGraphics((s) => s.failures);
  return (
    <div className="grid h-full place-items-center p-6">
      <div role="alert" className="glass relative z-10 w-full max-w-sm rounded-xl p-4 text-sm">
        <p className="mb-1 flex items-center gap-2 font-semibold">
          <MonitorX size={18} aria-hidden className="shrink-0 text-warn" />
          {t('The 3D view is not available')}
        </p>
        <p className="mb-2 text-ink-2">{t(WHAT[failure?.kind ?? 'refused'])}</p>
        <ul className="mb-3 list-disc space-y-0.5 pl-5 text-ink-2">
          {(failure?.kind === 'blocked' || failure?.kind === 'lost') && <li>{t('Reload this page.')}</li>}
          <li>{t('Close every browser window and open it again.')}</li>
          <li>
            {t('Check WebGL2 on')} <code className="text-ink select-all">edge://gpu</code>.
          </li>
          <li>{t('Try another browser.')}</li>
        </ul>
        <div className="flex items-center gap-3">
          <button
            className="rounded-md bg-accent px-3 py-1.5 font-medium text-bg hover:brightness-110"
            onClick={retry}
          >
            {t('Retry')}
          </button>
          {failures > 1 && (
            <span className="text-xs text-ink-2">{t('Tried {n} times', { n: failures })}</span>
          )}
        </div>
        {failure && (
          <details className="mt-3 text-xs text-ink-2">
            <summary className="cursor-pointer">{t('Details')}</summary>
            <p className="mt-1 max-h-32 overflow-y-auto break-words select-text">{failure.detail}</p>
          </details>
        )}
      </div>
    </div>
  );
}

/** While the browser is given time to bring the picture back. */
export function Restoring() {
  const t = useT();
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      <span role="status" className="glass flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-ink-2">
        <LoaderCircle size={14} aria-hidden className="animate-spin text-accent" />{' '}
        {t('Restoring the 3D view…')}
      </span>
    </div>
  );
}

/**
 * There being no renderer is a state of the graphics, which is shown above. Anything else that goes wrong in the scene
 * is a fault of the app, and goes on to whoever shows those.
 */
export class GraphicsBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  override state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  override render() {
    const { error } = this.state;
    if (error instanceof GraphicsError) return <GraphicsFailure />;
    if (error) throw error;
    return this.props.children;
  }
}
