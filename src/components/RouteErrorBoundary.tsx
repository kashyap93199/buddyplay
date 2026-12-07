import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

type Props = { children: ReactNode };
type State = { hasError: boolean };

// Catches render errors in one route so the rest of the app keeps working.
// The fallback never shows the error message or any backend detail.
export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('BuddyPlay screen error', error instanceof Error ? error.name : 'unknown', info.componentStack ? 'component stack available' : '');
  }

  private readonly reset = () => this.setState({ hasError: false });

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="bp-page flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-semibold">This screen could not load.</h1>
        <p className="max-w-sm opacity-80">Try again, or go back to the start.</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={this.reset}
            className="rounded-full border px-5 py-2 font-medium"
          >
            Try again
          </button>
          <Link to="/login" className="rounded-full border px-5 py-2 font-medium">
            Back to start
          </Link>
        </div>
      </main>
    );
  }
}
