import React, { useEffect, useId, useRef } from 'react';
import { Palette, RotateCcw, X } from 'lucide-react';
import {
  ACCENT_PRESETS,
  QUICK_THEME_BUNDLES,
  resetUiCustomization,
  SURFACE_THEMES,
  type CardBorderLevel,
  type FontScale,
  type QuickThemeBundle,
  type SurfaceThemeId,
  type UiCustomizationSettings,
  type UiDensity,
  type WaveformStyle,
} from '../../shared/customization';
import { StudioPreview } from './StudioPreview';

interface CustomizationModalProps {
  inline?: boolean;
  open: boolean;
  value: UiCustomizationSettings;
  onChange: (next: UiCustomizationSettings) => void;
  onClose: () => void;
}

const patchMatches = (value: UiCustomizationSettings, patch: QuickThemeBundle['patch']): boolean =>
  (Object.entries(patch) as Array<[keyof UiCustomizationSettings, UiCustomizationSettings[keyof UiCustomizationSettings]]>)
    .every(([key, v]) => value[key] === v);

interface SegOption<T extends string> {
  value: T;
  label: string;
}

/** Сегментированный переключатель: одинаковая ширина/высота сегментов, role=radio + стрелки. */
const SegGroup = <T extends string,>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<SegOption<T>>;
  onChange: (next: T) => void;
}) => {
  const labelId = useId();
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(0, options.findIndex((o) => o.value === value));

  const focusAt = (index: number) => {
    const clamped = (index + options.length) % options.length;
    onChange(options[clamped].value);
    btnRefs.current[clamped]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        focusAt(activeIndex + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        focusAt(activeIndex - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusAt(0);
        break;
      case 'End':
        event.preventDefault();
        focusAt(options.length - 1);
        break;
      default:
        break;
    }
  };

  return (
    <div className="appearance-row">
      <span className="appearance-row-label" id={labelId}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="appearance-seg" onKeyDown={onKeyDown}>
        {options.map((option, i) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                btnRefs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(option.value)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

/** Тумблер в рамке с заголовком и подписью (вся строка — кнопка role=switch). */
const SwitchCell: React.FC<{
  title: string;
  sub: string;
  on: boolean;
  accent: string;
  onChange: (next: boolean) => void;
  full?: boolean;
}> = ({ title, sub, on, accent, onChange, full = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={title}
    onClick={() => onChange(!on)}
    className="appearance-switch"
    style={full ? { width: '100%' } : undefined}
  >
    <span className="appearance-switch-text">
      <b>{title}</b>
      <small>{sub}</small>
    </span>
    <span className="appearance-track" style={{ background: on ? accent : '#26262c' }} aria-hidden="true">
      <span className="appearance-thumb" style={{ left: on ? 20 : 3 }} />
    </span>
  </button>
);

export const CustomizationModal: React.FC<CustomizationModalProps> = ({
  inline = false,
  open,
  value,
  onChange,
  onClose,
}) => {
  // Двухшаговый сброс: первый клик просит подтверждение, второй — сбрасывает (4 с на раздумье).
  const [resetArmed, setResetArmed] = React.useState(false);
  useEffect(() => {
    if (!resetArmed) return;
    const timer = window.setTimeout(() => setResetArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [resetArmed]);
  // Escape закрывает боковую панель (только не в inline-режиме)
  useEffect(() => {
    if (!open || inline) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, inline, onClose]);

  if (!open) return null;

  const update = (patch: Partial<UiCustomizationSettings>) => {
    onChange({ ...value, ...patch });
  };

  const controls = (
    <>
      {/* Готовые стили */}
      <section>
        <div className="appearance-cap">
          <span>Готовые стили</span>
        </div>
        <div className="appearance-presets">
          {QUICK_THEME_BUNDLES.map((bundle) => {
            const selected = patchMatches(value, bundle.patch);
            return (
              <button
                key={bundle.id}
                type="button"
                aria-pressed={selected}
                onClick={() => update(bundle.patch)}
                className="appearance-preset"
              >
                <span className="appearance-dots" aria-hidden="true">
                  {bundle.dots.map((dot, i) => (
                    <i key={i} style={{ background: dot }} />
                  ))}
                </span>
                <b>{bundle.name}</b>
                <small>{bundle.description}</small>
              </button>
            );
          })}
        </div>
      </section>

      {/* Тема фона */}
      <section>
        <div className="appearance-cap">
          <span>Тема фона</span>
        </div>
        <div className="appearance-themes">
          {SURFACE_THEMES.map((theme) => {
            const selected = value.themeMode === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                aria-pressed={selected}
                onClick={() => update({ themeMode: theme.id as SurfaceThemeId })}
                className="appearance-theme"
                style={{ background: theme.bgBase }}
              >
                {theme.name}
              </button>
            );
          })}
        </div>
      </section>

      {/* Акцентный цвет */}
      <section>
        <div className="appearance-cap">
          <span>Акцентный цвет</span>
          <span className="flex items-center gap-2">
            <span className="appearance-cap-mono">{value.accentColor.toUpperCase()}</span>
            <input
              type="color"
              value={value.accentColor}
              onChange={(e) => update({ accentColor: e.target.value })}
              className="appearance-color-input"
              aria-label="Свой цвет акцента"
              title="Свой цвет акцента"
            />
          </span>
        </div>
        <div className="appearance-accents">
          {ACCENT_PRESETS.map((preset) => {
            const selected = value.accentColor.toLowerCase() === preset.color.toLowerCase();
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                title={preset.name}
                aria-label={preset.name}
                onClick={() => update({ accentColor: preset.color })}
                className="appearance-swatch"
                style={{ color: preset.color }}
              >
                <i style={{ background: preset.color }} />
              </button>
            );
          })}
        </div>
      </section>

      {/* Четыре строки «label + сегмент» */}
      <div className="flex flex-col gap-3">
        <SegGroup<WaveformStyle>
          label="Стиль волны"
          value={value.waveformStyle}
          onChange={(waveformStyle) => update({ waveformStyle })}
          options={[
            { value: 'mirrored', label: 'Зеркальная' },
            { value: 'classic', label: 'Плотная' },
            { value: 'minimal', label: 'Линия' },
          ]}
        />
        <SegGroup<FontScale>
          label="Масштаб"
          value={value.fontScale}
          onChange={(fontScale) => update({ fontScale })}
          options={[
            { value: 'compact', label: 'Мелкий' },
            { value: 'normal', label: 'Обычный' },
            { value: 'large', label: 'Крупный' },
          ]}
        />
        <SegGroup<UiDensity>
          label="Плотность строк"
          value={value.density}
          onChange={(density) => update({ density })}
          options={[
            { value: 'comfortable', label: 'Комфортная' },
            { value: 'compact', label: 'Компактная' },
          ]}
        />
        <SegGroup<CardBorderLevel>
          label="Обводка строк"
          value={value.cardBorderLevel}
          onChange={(cardBorderLevel) => update({ cardBorderLevel })}
          options={[
            { value: 'subtle', label: 'Мягкая' },
            { value: 'crisp', label: 'Чёткая' },
            { value: 'bright', label: 'Яркая' },
          ]}
        />
      </div>

      {/* Тумблеры в два столбца */}
      <div className="appearance-switch-grid">
        <SwitchCell
          title="Свечение от обложки"
          sub="Подсветка сцены под трек"
          on={value.adaptiveGlow}
          accent={value.accentColor}
          onChange={(adaptiveGlow) => update({ adaptiveGlow })}
        />
        <SwitchCell
          title="Матовое стекло"
          sub="Размытие панелей и подложек"
          on={value.glassBlur}
          accent={value.accentColor}
          onChange={(glassBlur) => update({ glassBlur })}
        />
      </div>

      {/* Плавающая боковая панель — во всю ширину */}
      <SwitchCell
        full
        title="Плавающая боковая панель"
        sub="Панель отделена от края окна и открывается кнопкой «Driftune» в шапке"
        on={value.floatingSidebar}
        accent={value.accentColor}
        onChange={(floatingSidebar) => update({ floatingSidebar })}
      />
    </>
  );

  const foot = (
    <div className="appearance-foot">
      <span className="appearance-foot-note">Все параметры меняют реальный интерфейс</span>
      <button
        type="button"
        className="appearance-reset"
        style={resetArmed ? { borderColor: 'color-mix(in srgb, #f43f5e 45%, transparent)', color: '#fda4af' } : undefined}
        onClick={() => {
          if (!resetArmed) { setResetArmed(true); return; }
          setResetArmed(false);
          onChange(resetUiCustomization(value));
        }}
        onBlur={() => setResetArmed(false)}
        aria-label={resetArmed ? 'Подтвердить сброс оформления' : 'Сбросить оформление'}
        title={resetArmed ? 'Нажмите ещё раз — запомненный профиль прокси останется' : 'Сбросить оформление'}
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {resetArmed ? 'Точно сбросить?' : 'Сбросить'}
      </button>
    </div>
  );

  if (!inline) {
    // Боковая панель «Студия кастомизации» (открывается из меню сайдбара)
    return (
      <div className="fixed inset-0 z-[200]">
        <button
          type="button"
          aria-label="Закрыть студию кастомизации"
          onClick={onClose}
          className="custom-side-backdrop absolute inset-0 bg-black/60 wc-glass cursor-pointer"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Студия кастомизации"
          className="custom-side-panel is-side absolute inset-y-0 right-0 w-[min(440px,100vw)] h-full flex flex-col bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] border-l border-white/15 shadow-2xl overflow-hidden"
        >
          <div className="px-4 py-3.5 shrink-0 border-b border-white/[0.08] flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center border border-white/15 shrink-0"
                style={{ backgroundColor: `${value.accentColor}26`, color: value.accentColor }}
              >
                <Palette className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white">Студия кастомизации</h2>
                <p className="text-[11px] text-zinc-400 leading-snug">Темы, акцент, волна, плотность и панель</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              title="Закрыть"
              className="w-8 h-8 rounded-full bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] flex items-center justify-center text-zinc-300 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
            <StudioPreview value={value} />
            {controls}
            {foot}
          </div>
        </div>
      </div>
    );
  }

  // Inline-режим: раздел «Внешний вид» в настройках — одна карточка, две колонки
  return (
    <div className="appearance-card">
      <div className="appearance-card-grid">
        <div className="appearance-controls">
          {controls}
          {foot}
        </div>
        <div className="appearance-preview-cell">
          <StudioPreview value={value} />
        </div>
      </div>
    </div>
  );
};
