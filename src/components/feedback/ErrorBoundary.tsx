import { AlertTriangle } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Contains a rendering error to the current page instead of blanking the whole app.
 * Stored data is untouched: it only shows a recovery message.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Ledger Book page error', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card mx-auto max-w-lg p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-negative/12 text-negative">
          <AlertTriangle className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 font-display text-2xl font-bold text-fg">This page couldn’t be shown</h1>
        <p className="mt-2 text-sm text-fg-2">
          Something went wrong while drawing this page. Your saved data is not affected.
        </p>
        <p className="mt-3 rounded-lg bg-white/[0.06] px-3 py-2 font-mono text-xs break-words text-fg-2">{this.state.error.message}</p>
        <div className="mt-6 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="h-10 rounded-xl border border-line bg-white/[0.035] px-4 text-sm font-medium hover:bg-white/[0.06]"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-10 rounded-xl bg-teal-deep px-4 text-sm font-semibold text-[#effaf6] hover:bg-teal-deep-hover"
          >
            Reload app
          </button>
        </div>
      </div>
    );
  }
}
