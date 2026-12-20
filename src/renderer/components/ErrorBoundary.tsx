import React from 'react';
import { AlertTriangle, ClipboardCopy, RotateCcw, RefreshCw } from 'lucide-react';
import { sanitizeLogText } from '../../shared/sanitizeLog';
import { t } from '../../i18n';

interface ErrorBoundaryProps {
  /** Человекочитаемое имя региона — попадает в отчёт. */
  label: string;
  children: React.ReactNode;
  /** Что показывать вместо упавшего региона. По умолчанию — карточка с отчётом. */
  fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
  copied: boolean;
}

/**
 * Граница ошибки рендера: падение одного региона (раздел, плеер, оверлей)
 * не должно уносить всё приложение и играющую музыку.
 * Отчёт об ошибке санитизируется перед отправкой в буфер обмена.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, copied: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error, copied: false };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Единственное место, куда пишем: консоль (её tail уходит в «Копировать отчёт»)
    console.error(`[driftune] region crashed: ${this.props.label}`, sanitizeLogText(String(error?.stack ?? error)), sanitizeLogText(String(info?.componentStack ?? '')));
  }

  private reset = (): void => {
    this.setState({ error: null, copied: false });
  };

  private reload = (): void => {
    window.location.reload();
  };

  private copyReport = (): void => {
    const error = this.state.error;
    const raw = [
      t('main.errorBoundaryReportTitle'),
      t('main.errorBoundaryRegion', { label: this.props.label }),
      t('main.errorBoundaryLine', { name: error?.name ?? 'Error', message: error?.message ?? '' }),
      t('main.errorBoundaryStackLine', { stack: error?.stack ?? t('main.errorBoundaryNoStack') }),
    ].join('\n');
    const text = sanitizeLogText(raw);
    void navigator.clipboard?.writeText(text).then(
      () => this.setState({ copied: true }),
      () => this.setState({ copied: false }),
    );
  };

  render(): React.ReactNode {
    const { error, copied } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;

    return (
      <div role="alert" className="h-full min-h-[240px] flex flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="w-12 h-12 rounded-2xl bg-[color-mix(in_srgb,var(--wc-danger)_10%,transparent)] flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" style={{ color: 'var(--wc-danger)' }} />
        </div>
        <h2 className="text-sm font-semibold text-zinc-100">{t('main.errorBoundaryTitle')}</h2>
        <p className="text-[11px] text-[color:var(--text-muted)] max-w-md break-words">{String(error.message || error)}</p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button type="button" onClick={this.reset} className="h-9 px-4 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] text-[11px] font-semibold text-zinc-200 hover:text-white transition cursor-pointer inline-flex items-center gap-2">
            <RotateCcw className="w-3.5 h-3.5" />
            {t('main.errorBoundaryReloadSection')}
          </button>
          <button type="button" onClick={this.copyReport} className="h-9 px-4 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] text-[11px] font-semibold text-zinc-200 hover:text-white transition cursor-pointer inline-flex items-center gap-2">
            <ClipboardCopy className="w-3.5 h-3.5" />
            {copied ? t('main.errorBoundaryCopied') : t('main.errorBoundaryCopyReport')}
          </button>
          <button type="button" onClick={this.reload} className="h-9 px-4 rounded-xl text-[11px] font-semibold text-white transition cursor-pointer inline-flex items-center gap-2" style={{ background: 'color-mix(in srgb, var(--wc-accent) 80%, #000)' }}>
            <RefreshCw className="w-3.5 h-3.5" />
            {t('main.errorBoundaryReloadWindow')}
          </button>
        </div>
      </div>
    );
  }
}
