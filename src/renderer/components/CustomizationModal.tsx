import React, { useEffect } from 'react';
import {
  AudioWaveform,
  Check,
  LayoutTemplate,
  Palette,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  createDefaultUiCustomization,
  getSurfaceTheme,
  hexToRgba,
  LOGO_ACCENT_DEFAULT,
  QUICK_THEME_BUNDLES,
  SURFACE_THEMES,
  type CardBorderLevel,
  type FontScale,
  type SurfaceThemeId,
  type UiCustomizationSettings,
  type UiDensity,
  type WaveformStyle,
} from '../../shared/customization';
import { AppLogo } from './AppLogo';

const LOGO_PRESETS = [{ id: 'brand', name: 'Фирменный', color: LOGO_ACCENT_DEFAULT }, ...ACCENT_PRESETS];

const PREVIEW_BARS = [0.32,0.55,0.78,0.5,0.66,0.9,0.62,0.42,0.7,0.95,0.58,0.36,0.6,0.84,0.72,0.48,0.64,0.88,0.52,0.4,0.74,0.96,0.68,0.44,0.6,0.8,0.56,0.38,0.66,0.9,0.62,0.46,0.7,0.82,0.54,0.34,0.58,0.76,0.5,0.4,0.62,0.86,0.6,0.42,0.7,0.94,0.52,0.38,0.6];

interface CustomizationModalProps {
  inline?: boolean;
  open: boolean;
  value: UiCustomizationSettings;
  onChange: (next: UiCustomizationSettings) => void;
  onClose: () => void;
}

export const CustomizationModal: React.FC<CustomizationModalProps> = ({
  inline = false,
  open,
  value,
  onChange,
  onClose,
}) => {
  // Escape закрывает панель (только не в inline-режиме)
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

  const previewTheme = getSurfaceTheme(value.themeMode);
  const previewFont = { compact: 11, normal: 12, large: 14 }[value.fontScale];
  const previewPad = value.density === 'compact' ? '6px 12px' : '10px 12px';
  const previewBorder = {
    subtle: 'rgba(255,255,255,0.08)',
    crisp: 'rgba(255,255,255,0.15)',
    bright: 'rgba(255,255,255,0.32)',
  }[value.cardBorderLevel];
  const barColor = value.accentColor;
  const btn = (size: number): React.CSSProperties => ({
    width: size, height: size, borderRadius: size / 2,
    display: 'grid', placeItems: 'center',
    background: 'transparent', border: '1px solid transparent',
    color: '#e8e8ee',
  });

  return (
    <div className={inline ? '' : 'fixed inset-0 z-[200]'}>
      {/* Затемнение фона; клик закрывает боковую панель */}
      {!inline && (
        <button
          type="button"
          aria-label="Закрыть студию кастомизации"
          onClick={onClose}
          className="custom-side-backdrop absolute inset-0 bg-black/60 backdrop-blur-[2px] cursor-pointer"
        />
      )}
      <div
        role={inline ? undefined : 'dialog'}
        aria-modal={inline ? undefined : true}
        aria-label={inline ? undefined : 'Студия кастомизации'}
        className={
          inline
            ? 'app-dialog rounded-3xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] border border-white/15 shadow-2xl overflow-hidden'
            : 'custom-side-panel absolute inset-y-0 right-0 w-[min(420px,100vw)] h-full flex flex-col bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] border-l border-white/15 shadow-2xl overflow-hidden'
        }
      >
        {/* Header */}
        <div className={`${inline ? 'px-3 py-2.5' : 'px-4 py-4'} shrink-0 border-b border-white/[0.08] flex items-center justify-between`}>
          <div className="flex items-center gap-2.5">
            <div
              className={`${inline ? 'w-7 h-7 rounded-lg' : 'w-9 h-9 rounded-xl'} flex items-center justify-center border border-white/15`}
              style={{ backgroundColor: `${value.accentColor}26`, color: value.accentColor }}
            >
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className={`${inline ? 'text-sm' : 'text-base'} font-bold text-white`}>Студия кастомизации</h2>
              {!inline && <p className="text-[11px] text-zinc-400 leading-snug">
                Темы фона, акцент, волноформа, плотность и панель навигации
              </p>}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button aria-label="Сбросить оформление"
              type="button"
              onClick={() => onChange(createDefaultUiCustomization())}
              title="Сбросить оформление"
              className="h-8 px-2.5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] text-xs text-zinc-300 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Сбросить
            </button>
            {!inline && (            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="w-8 h-8 rounded-full bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] flex items-center justify-center text-zinc-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>)}
          </div>
        </div>

        {/* Body */}
        <div className={inline ? 'custom-inline p-3 space-y-2.5' : 'flex-1 overflow-y-auto p-4 space-y-4'}>
          {/* Live preview of the chosen settings */}
          <div className="custom-preview" style={{ background: previewTheme.bgElevated, borderColor: previewBorder }} aria-label="Предпросмотр оформления">
            <div className="custom-preview-head">
              <span>Предпросмотр</span>
              <span className="custom-preview-hex">{value.accentColor.toUpperCase()}</span>
            </div>
            <div className="custom-preview-track" style={{ padding: previewPad, borderColor: previewBorder, fontSize: previewFont, background: hexToRgba(value.accentColor, 0.16) }}>
              <div className="custom-preview-art" style={{ background: `linear-gradient(135deg, ${value.accentColor}, ${hexToRgba(value.accentColor, 0.35)})` }}><Pause className="w-4 h-4" /></div>
              <div className="min-w-0 flex-1">
                <div className="custom-preview-title">Midnight Drift — Lena</div>
                <div className="custom-preview-sub">Синтвейв · репост · 3:42</div>
              </div>
              <div className="custom-preview-like" style={{ color: value.accentColor }}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 21s-7.5-4.9-10-9.3C.4 8.4 2.7 5 6.5 5c2.2 0 3.9 1.2 5.5 3.2C13.6 6.2 15.3 5 17.5 5c3.8 0 6.1 3.4 4.5 6.7C19.5 16.1 12 21 12 21z"/></svg>
              </div>
            </div>
            <div className="custom-preview-wave" aria-hidden="true">
              {PREVIEW_BARS.map((height, i) => {
                const played = i / PREVIEW_BARS.length <= 0.45;
                const style: React.CSSProperties = {
                  height: `${Math.max(8, Math.round(height * 100))}%`,
                  background: played ? barColor : 'rgba(255,255,255,0.22)',
                  opacity: value.waveformStyle === 'minimal' ? 0.85 : 1,
                  width: value.waveformStyle === 'minimal' ? 2 : value.waveformStyle === 'classic' ? 4 : 3,
                  borderRadius: value.waveformStyle === 'mirrored' ? 999 : 2,
                };
                return <span key={i} style={style} className={value.waveformStyle === 'mirrored' ? 'custom-preview-bar is-mirrored' : 'custom-preview-bar'} />;
              })}
            </div>
            <div className="custom-preview-controls">
              <span style={btn(30)}><Shuffle className="w-3.5 h-3.5" /></span>
              <span style={btn(30)}><SkipBack className="w-4 h-4" fill="currentColor" /></span>
              <span style={{ ...btn(38), background: value.accentColor, borderColor: 'transparent', color: '#160b02', boxShadow: `0 4px 16px ${hexToRgba(value.accentColor, 0.5)}` }}><Play className="w-4 h-4" fill="currentColor" /></span>
              <span style={btn(30)}><SkipForward className="w-4 h-4" fill="currentColor" /></span>
              <span style={btn(30)}><Repeat className="w-3.5 h-3.5" /></span>
            </div>
          </div>
          {/* Quick 1-click theme bundles */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5" style={{ color: value.accentColor }} />
              Готовые стили в 1 клик
            </div>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_THEME_BUNDLES.map((bundle) => {
                const isSelected =
                  bundle.patch.accentColor?.toLowerCase() === value.accentColor.toLowerCase() &&
                  bundle.patch.themeMode === value.themeMode &&
                  bundle.patch.waveformStyle === value.waveformStyle;
                return (
                  <button
                    key={bundle.id}
                    type="button"
                    onClick={() => update(bundle.patch)}
                    style={
                      isSelected
                        ? {
                            borderColor: value.accentColor,
                            backgroundColor: `${value.accentColor}1c`,
                          }
                        : undefined
                    }
                    className="p-2.5 rounded-xl border border-white/[0.09] bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] text-left transition cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-white truncate">{bundle.name}</div>
                    <div className="text-[10px] text-zinc-400 mt-0.5 line-clamp-1">
                      {bundle.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Surface themes */}
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Тема фона
            </span>
            <div className="grid grid-cols-2 gap-2">
              {SURFACE_THEMES.map((theme) => {
                const selected = value.themeMode === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => update({ themeMode: theme.id as SurfaceThemeId })}
                    style={selected ? { borderColor: value.accentColor } : undefined}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-white'
                        : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-lg shrink-0 border border-white/20 flex items-center justify-center"
                      style={{ backgroundColor: theme.swatch }}
                    >
                      {selected && <Check className="w-3 h-3 text-white" />}
                    </span>
                    <span className="text-xs font-medium truncate">{theme.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Logo accent */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                <AppLogo size={20} className="w-5 h-5 rounded-[4px]" glow={false} />
                Акцент логотипа
              </span>
              <div className="flex items-center gap-2">
                <button aria-label="Вернуть фирменный синий"
                  type="button"
                  onClick={() => update({ logoAccent: LOGO_ACCENT_DEFAULT })}
                  title="Вернуть фирменный синий"
                  className="text-[10px] uppercase tracking-wider text-[color:var(--text-muted)] hover:text-zinc-200 transition cursor-pointer"
                >
                  Фирменный
                </button>
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <span className="font-mono text-[11px] text-zinc-400">{value.logoAccent}</span>
                  <input
                    type="color"
                    value={value.logoAccent}
                    onChange={(e) => update({ logoAccent: e.target.value })}
                    className="w-7 h-7 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                  />
                </label>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {LOGO_PRESETS.map((preset) => {
                const selected = value.logoAccent.toLowerCase() === preset.color.toLowerCase();
                return (
                  <button aria-label={preset.name}
                    key={preset.id}
                    type="button"
                    onClick={() => update({ logoAccent: preset.color })}
                    title={preset.name}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-[color-mix(in_srgb,var(--wc-logo-accent,var(--wc-accent))_20%,transparent)] border-white/30 text-white'
                        : 'bg-[color-mix(in_srgb,var(--wc-logo-accent,var(--wc-accent))_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-logo-accent,var(--wc-accent))_12%,transparent)] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0 flex items-center justify-center border border-white/20"
                      style={{ backgroundColor: preset.color }}
                    >
                      {selected && <Check className="w-2.5 h-2.5 text-white" />}
                    </span>
                    <span className="text-xs font-medium truncate">{preset.name}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] leading-snug text-[color:var(--text-muted)]">Неон волны в логотипе: шапка, мини-плеер, «О приложении», онбординг и окно входа. По умолчанию — фирменный синий.</p>
          </div>

          {/* Accent colors */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Акцентный цвет
              </span>
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <span className="font-mono text-[11px] text-zinc-400">{value.accentColor}</span>
                <input
                  type="color"
                  value={value.accentColor}
                  onChange={(e) => update({ accentColor: e.target.value })}
                  className="w-7 h-7 rounded-lg bg-transparent border border-white/15 cursor-pointer"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const selected = value.accentColor.toLowerCase() === preset.color.toLowerCase();
                return (
                  <button aria-label={preset.name}
                    key={preset.id}
                    type="button"
                    onClick={() => update({ accentColor: preset.color })}
                    title={preset.name}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] border-white/30 text-white'
                        : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] border-white/[0.08] text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0 flex items-center justify-center border border-white/20"
                      style={{ backgroundColor: preset.color }}
                    >
                      {selected && <Check className="w-2.5 h-2.5 text-white" />}
                    </span>
                    <span className="text-xs font-medium truncate">{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Waveform style & Corner radius */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                <AudioWaveform className="w-3.5 h-3.5 text-zinc-400" />
                Стиль волноформы
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['mirrored', 'Зеркальная'],
                    ['classic', 'Плотная'],
                    ['minimal', 'Линия'],
                  ] as Array<[WaveformStyle, string]>
                ).map(([id, label]) => {
                  const active = value.waveformStyle === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update({ waveformStyle: id })}
                      style={active ? { borderColor: value.accentColor } : undefined}
                      className={`h-9 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-white'
                          : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border-white/[0.08] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>

          {/* Font scale */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Масштаб интерфейса
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['compact', 'Мелкий'],
                    ['normal', 'Обычный'],
                    ['large', 'Крупный'],
                  ] as Array<[FontScale, string]>
                ).map(([id, label]) => {
                  const active = value.fontScale === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update({ fontScale: id })}
                      style={active ? { borderColor: value.accentColor } : undefined}
                      className={`h-9 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-white'
                          : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border-white/[0.08] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 gap-2">
            <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.09] cursor-pointer hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] transition">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-zinc-300" />
                  Свечение от обложки
                </div>
                <div className="text-[10px] text-zinc-400 mt-0.5">
                  Подцветка под трек
                </div>
              </div>
              <input
                type="checkbox"
                checked={value.adaptiveGlow}
                onChange={(e) => update({ adaptiveGlow: e.target.checked })}
                style={{ accentColor: value.accentColor }}
                className="w-4 h-4 cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.09] cursor-pointer hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] transition">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <LayoutTemplate className="w-3.5 h-3.5 text-zinc-300" />
                  Всплывающее меню
                </div>
                <div className="text-[10px] text-zinc-400 mt-0.5">
                  Медиатека поверх экрана
                </div>
              </div>
              <input
                type="checkbox"
                checked={value.floatingSidebar}
                onChange={(e) => update({ floatingSidebar: e.target.checked })}
                style={{ accentColor: value.accentColor }}
                className="w-4 h-4 cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.09] cursor-pointer hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] transition">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">Матовое стекло</div>
                <div className="text-[10px] text-zinc-400 mt-0.5">
                  Размытие панелей
                </div>
              </div>
              <input
                type="checkbox"
                checked={value.glassBlur}
                onChange={(e) => update({ glassBlur: e.target.checked })}
                style={{ accentColor: value.accentColor }}
                className="w-4 h-4 cursor-pointer shrink-0"
              />
            </label>
          </div>

          {/* List density & Border contrast */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Плотность треков
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['comfortable', 'Комфортная'],
                    ['compact', 'Компактная'],
                  ] as Array<[UiDensity, string]>
                ).map(([id, label]) => {
                  const active = value.density === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update({ density: id })}
                      style={active ? { borderColor: value.accentColor } : undefined}
                      className={`h-9 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-white'
                          : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border-white/[0.08] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Белая обводка строк
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['subtle', 'Мягкая'],
                    ['crisp', 'Чёткая'],
                    ['bright', 'Яркая'],
                  ] as Array<[CardBorderLevel, string]>
                ).map(([id, label]) => {
                  const active = value.cardBorderLevel === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => update({ cardBorderLevel: id })}
                      style={active ? { borderColor: value.accentColor } : undefined}
                      className={`h-9 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        active
                          ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-white'
                          : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border-white/[0.08] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
