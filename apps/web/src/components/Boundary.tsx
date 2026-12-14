import { LoaderCircle, TriangleAlert } from 'lucide-react';
import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<
  { children: ReactNode; label: string },
  { error: Error | null }
> {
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

export function Loading({ text }: { text: string }) {
  return (
    <div className="grid h-full place-items-center text-sm text-ink-2">
      <span className="flex items-center gap-2">
        <LoaderCircle size={18} className="animate-spin text-accent" /> {text}
      </span>
    </div>
  );
}
