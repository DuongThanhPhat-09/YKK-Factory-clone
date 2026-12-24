import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { t } from '../i18n';
import { isMissingPart } from '../reload';

export class ErrorBoundary extends Component<
  { children: ReactNode; label: string },
  { error: Error | null }
> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    // Asked for once more, a part that failed to load fails at once.
    const gone = isMissingPart(error);
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div>
          <TriangleAlert className="mx-auto mb-2 text-amber-400" />
          <p className="font-semibold">{t('{what} failed to load', { what: t(this.props.label) })}</p>
          <p className="mb-3 max-w-md text-sm text-ink-2">{error.message}</p>
          <button
            className="rounded-md bg-panel-2 px-3 py-1.5 text-sm"
            onClick={() => (gone ? location.reload() : this.setState({ error: null }))}
          >
            {t(gone ? 'Reload page' : 'Try again')}
          </button>
        </div>
      </div>
    );
  }
}

export function Loading({ text }: { text: string }) {
  return (
    <div className="grid h-full place-items-center text-sm text-ink-2">
      <span className="flex items-center gap-2">
        <LoaderCircle size={18} className="animate-spin text-accent" /> {text}
      </span>
    </div>
  );
}
