/**
 * Карточка «Язык» для настроек → Внешний вид.
 * Список отсортирован по нативному названию; смена применяется сразу (без перезапуска).
 * «Автоматически» = по системной локали Windows.
 */
import React from 'react';
import { Check, Languages } from 'lucide-react';
import { useT } from './index';
import {
  isPseudoEnabled,
  nativeLanguageName,
  sortedSupportedLanguages,
  PSEUDO_LANGUAGE,
} from '../../i18n';
import { Tooltip } from '../components/Tooltip';

export interface LanguageCardProps {
  /** Текущее значение настройки: undefined/«auto» = автоматически. */
  language?: string;
  /** Сохранить и применить язык (или 'auto'). */
  onLanguageChange: (language: string) => void | Promise<void>;
}

export const LanguageCard: React.FC<LanguageCardProps> = ({ language, onLanguageChange }) => {
  const t = useT();
  const isAuto = !language || language === 'auto';
  const options: Array<{ code: string; label: string }> = [
    { code: 'auto', label: t('settings.languageAuto') },
    ...sortedSupportedLanguages().map((def) => ({ code: def.code, label: nativeLanguageName(def.code) })),
    ...(isPseudoEnabled() && import.meta.env.DEV
      ? [{ code: PSEUDO_LANGUAGE, label: nativeLanguageName(PSEUDO_LANGUAGE) }]
      : []),
  ];

  return (
    <div className="rounded-2xl border border-white/[0.06] bg-[var(--bg-elevated)] overflow-hidden mb-4">
      <div className="px-5 pt-4 pb-2 flex items-center gap-3">
        <div className="w-8 h-8 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] flex items-center justify-center shrink-0">
          <Languages className="w-4 h-4 text-[color:var(--wc-accent-light)]" />
        </div>
        <div className="min-w-0">
          <div className="text-[13px] font-bold text-zinc-100">{t('settings.language')}</div>
          <p className="text-[11px] text-[color:var(--text-muted)] leading-snug mt-0.5">{t('settings.languageDescription')}</p>
        </div>
      </div>
      <div className="px-3 pb-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {options.map((option) => {
          const active = option.code === 'auto' ? isAuto : language === option.code;
          return (
            <button
              key={option.code}
              type="button"
              onClick={() => void onLanguageChange(option.code)}
              aria-pressed={active}
              className={`h-9 px-3 rounded-xl flex items-center justify-between gap-2 text-[12px] font-semibold transition cursor-pointer border ${
                active
                  ? 'border-[color-mix(in_srgb,var(--wc-accent)_45%,transparent)] bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] text-white'
                  : 'border-white/[0.10] bg-white/[0.02] text-zinc-400 hover:text-white hover:bg-white/[0.05] hover:border-white/[0.18]'
              }`}
            >
              <Tooltip label={option.label} className="w-full min-w-0"><span className="truncate text-left">{option.label}</span></Tooltip>
              {active && <Check className="w-4 h-4 shrink-0 text-[color:var(--wc-accent-light)]" />}
            </button>
          );
        })}
      </div>
    </div>
  );
};
