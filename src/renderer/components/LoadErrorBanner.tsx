import React from 'react';
import { TriangleAlert, RotateCcw } from 'lucide-react';
import { t } from '../../i18n';

interface LoadErrorBannerProps {
  /** Повторить загрузку (обычно — то же действие, что и первоначальная загрузка экрана). */
  onRetry: () => void;
}

/**
 * Компактная строка ошибки для списка с данными: список остаётся видимым,
 * но сверху сообщаем, что обновить не удалось, и даём повторить.
 */
export const LoadErrorBanner: React.FC<LoadErrorBannerProps> = ({ onRetry }) => (
  <div
    role="alert"
    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5"
  >
    <span className="flex items-center gap-2 text-xs text-amber-100/90 min-w-0">
      <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{t('common.toastLoadSoundCloudFailed')}</span>
    </span>
    <button
      type="button"
      onClick={onRetry}
      className="h-8 px-4 rounded-lg text-xs font-semibold text-amber-100 hover:text-white bg-amber-500/15 hover:bg-amber-500/25 transition cursor-pointer inline-flex items-center gap-1.5 shrink-0"
    >
      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
      {t('common.retry')}
    </button>
  </div>
);
