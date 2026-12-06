import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './styles.css';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || String(error),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[WaveCloud UI ErrorBoundary]', error, info.componentStack);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen bg-[#09090d] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl bg-[#12121a] border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-400">
              Восстановление интерфейса WaveCloud
            </div>
            <h1 className="text-lg font-bold text-white">Произошёл сбой отрисовки</h1>
            <p className="text-xs text-zinc-400 break-words leading-relaxed">
              {this.state.errorMessage || 'Непредвиденная ошибка интерфейса'}
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="h-9 px-4 rounded-xl wc-accent-btn hover:brightness-110 text-xs font-semibold text-white cursor-pointer"
              >
                Восстановить интерфейс
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-9 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-zinc-200 cursor-pointer"
              >
                Перезагрузить окно
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);
