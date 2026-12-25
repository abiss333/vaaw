import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, LifeBuoy, X } from 'lucide-react';
import type { HealthVerdict } from '../../shared/health';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

interface HealthBannerProps {
  verdict: HealthVerdict;
  /** Главная кнопка категории: «Войти заново» | «Проверить прокси» | «Повторить». */
  onPrimary: () => void;
  /** Открыть существующий сбор отчёта (supportReport) с категорией сбоя. */
  onReportProblem: () => void;
  /** Прятать до следующего срабатывания. */
  onDismiss: () => void;
}

/**
 * Ненавязчивый баннер вверху основной области: причина по-русски,
 * одна главная кнопка и (по запросу) шаги по устранению.
 */
export const HealthBanner: React.FC<HealthBannerProps> = ({
  verdict,
  onPrimary,
  onReportProblem,
  onDismiss,
}) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      role="status"
      aria-live="polite"
      className="wc-anim-rise mb-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-4 py-3 shadow-lg"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-amber-100 leading-snug">{verdict.headline}</p>
          <p className="mt-0.5 text-[11px] leading-snug text-amber-200/80">{verdict.detail}</p>

          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <button
              type="button"
              onClick={onPrimary}
              className="h-8 px-3.5 rounded-xl text-[11px] font-bold text-[#1a0d00] transition cursor-pointer hover:brightness-110"
              style={{ background: 'var(--wc-accent, #ff5500)' }}
            >
              {verdict.primaryLabel}
            </button>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="h-8 px-3 rounded-xl text-[11px] font-medium text-amber-100/90 border border-amber-500/30 hover:bg-amber-500/10 transition cursor-pointer inline-flex items-center gap-1"
            >
              {expanded ? t('main.healthHideSteps') : t('main.healthShowSteps')}
              {expanded ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={onReportProblem}
              className="h-8 px-3 rounded-xl text-[11px] font-medium text-amber-100/90 border border-amber-500/30 hover:bg-amber-500/10 transition cursor-pointer inline-flex items-center gap-1.5"
            >
              <LifeBuoy className="w-3.5 h-3.5" aria-hidden="true" />
              {t('main.healthReportProblem')}
            </button>
          </div>

          {expanded && (
            <ol className="mt-2 list-decimal pl-5 space-y-1 text-[11px] leading-snug text-amber-100/90">
              {verdict.hints.map((hint) => (
                <li key={hint}>{hint}</li>
              ))}
            </ol>
          )}
        </div>
        <Tooltip label={t('main.healthDismissTitle')}><button
          type="button"
          onClick={onDismiss}
          aria-label={t('main.healthDismissAria')}
         
          className="w-7 h-7 shrink-0 rounded-lg flex items-center justify-center text-amber-200/70 hover:text-amber-100 hover:bg-amber-500/10 transition cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button></Tooltip>
      </div>
    </div>
  );
};
