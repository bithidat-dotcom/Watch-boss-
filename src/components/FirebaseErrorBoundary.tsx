import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import { triggerManualSafeRestart } from '../game/safeRecovery';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let display = error.message || 'Unexpected cloud service error.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        display = `Firebase ${parsed.operationType ?? 'sync'} error (${parsed.path ?? 'database'}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: display };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="w-[100dvw] h-[100dvh] bg-zinc-950 text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-zinc-900 border border-red-500/50 p-6 space-y-4 shadow-2xl text-center">
            <div className="flex justify-center">
              <ShieldAlert className="w-10 h-10 text-red-500" />
            </div>
            <h2
              className="text-2xl font-bold text-white"
              style={{ fontFamily: "'Barlow Condensed', sans-serif" }}
            >
              SERVER SYNC INTERRUPTED
            </h2>
            <p className="text-xs text-zinc-300 leading-relaxed break-words">{this.state.message}</p>
            <div className="flex gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={triggerManualSafeRestart}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Safe Restart
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
