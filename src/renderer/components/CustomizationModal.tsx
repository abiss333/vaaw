import React from 'react';
import {
  AudioWaveform,
  Check,
  LayoutTemplate,
  Palette,
  Pause,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  createDefaultUiCustomization,
  hexToRgba,
  QUICK_THEME_BUNDLES,
  SURFACE_THEMES,
  type CardBorderLevel,
  type FontScale,
  type GlowIntensity,
  type PlayerButtonBg,
  type PlayerButtonBorder,
  type SurfaceThemeId,
  type UiCustomizationSettings,
  type UiDensity,
  type WaveformStyle,
} from '../../shared/customization';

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
  if (!open) return null;

  const update = (patch: Partial<UiCustomizationSettings>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <div
      className={inline ? '' : 'fixed inset-0 z-[200] bg-black/75 backdrop-blur-md flex items-center justify-center p-4'}
      onClick={inline ? undefined : onClose}
    >
      <div
        className="app-dialog w-full rounded-3xl bg-[#111119] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center border border-white/15"
              style={{ backgroundColor: `${value.accentColor}26`, color: value.accentColor }}
            >
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Студия кастомизации</h2>
              <p className="text-xs text-zinc-400">
                Темы фона, акцент, стиль волноформы, скругление, масштаб и панель навигации
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChange(createDefaultUiCustomization())}
              title="Сбросить оформление"
              className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs text-zinc-300 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Сбросить
            </button>
            {!inline && (            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>)}
          </div>
        </div>

        {/* Body */}
        <div className={inline ? 'p-6 space-y-5' : 'p-6 space-y-5 max-h-[78vh] overflow-y-auto'}>
          {/* Quick 1-click theme bundles */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5" style={{ color: value.accentColor }} />
              Готовые стили в 1 клик
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                    className="p-2.5 rounded-xl border border-white/[0.09] bg-white/[0.03] hover:bg-white/[0.07] text-left transition cursor-pointer"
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                        ? 'bg-white/[0.1] text-white'
                        : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.08] text-zinc-300'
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
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => update({ accentColor: preset.color })}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? 'bg-white/[0.1] border-white/30 text-white'
                        : 'bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.08] text-zinc-300'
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
                          ? 'bg-white/[0.1] text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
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
                Масштаб текста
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
                          ? 'bg-white/[0.1] text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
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
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.09] cursor-pointer hover:bg-white/[0.05] transition">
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

            <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.09] cursor-pointer hover:bg-white/[0.05] transition">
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

            <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.03] border border-white/[0.09] cursor-pointer hover:bg-white/[0.05] transition">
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
                          ? 'bg-white/[0.1] text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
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
                          ? 'bg-white/[0.1] text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Multimedia Player Buttons Customization */}
          <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.09] space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                  Кнопки мультимедиа
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Фон, обводка и свечение кнопок управления плеером
                </p>
              </div>
              {/* Live preview */}
              <div className="flex items-center gap-2 shrink-0 px-3 py-1.5 rounded-xl bg-black/35 border border-white/[0.06]">
                <span className="w-7 h-7 rounded-full wc-media-btn flex items-center justify-center text-zinc-200">
                  <SkipBack className="w-3.5 h-3.5 fill-current" />
                </span>
                <span
                  style={{ backgroundColor: value.accentColor }}
                  className="w-8 h-8 rounded-full wc-media-play-btn flex items-center justify-center text-white"
                >
                  <Pause className="w-3.5 h-3.5 fill-white" />
                </span>
                <span className="w-7 h-7 rounded-full wc-media-btn flex items-center justify-center text-zinc-200">
                  <SkipForward className="w-3.5 h-3.5 fill-current" />
                </span>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              {/* Background */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-zinc-400">Фон кнопок</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['glass', 'Стекло'],
                      ['solid', 'Тёмный'],
                      ['tinted', 'Акцент'],
                      ['transparent', 'Чистый'],
                    ] as Array<[PlayerButtonBg, string]>
                  ).map(([id, label]) => {
                    const active = (value.playerBtnBg || 'glass') === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => update({ playerBtnBg: id })}
                        style={
                          active
                            ? {
                                borderColor: value.accentColor,
                                backgroundColor: hexToRgba(value.accentColor, 0.16),
                              }
                            : undefined
                        }
                        className={`h-8 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Glow */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-zinc-400">Свечение</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['off', 'Выкл'],
                      ['soft', 'Мягкое'],
                      ['vivid', 'Яркое'],
                    ] as Array<[GlowIntensity, string]>
                  ).map(([id, label]) => {
                    const active = (value.playerBtnGlow || 'soft') === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => update({ playerBtnGlow: id })}
                        style={
                          active
                            ? {
                                borderColor: value.accentColor,
                                backgroundColor: hexToRgba(value.accentColor, 0.16),
                              }
                            : undefined
                        }
                        className={`h-8 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Border */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-zinc-400">Обводка</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['none', 'Нет'],
                      ['subtle', 'Тонкая'],
                      ['accent', 'Акцент'],
                      ['bright', 'Яркая'],
                    ] as Array<[PlayerButtonBorder, string]>
                  ).map(([id, label]) => {
                    const active = (value.playerBtnBorder || 'subtle') === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => update({ playerBtnBorder: id })}
                        style={
                          active
                            ? {
                                borderColor: value.accentColor,
                                backgroundColor: hexToRgba(value.accentColor, 0.16),
                              }
                            : undefined
                        }
                        className={`h-8 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? 'text-white'
                            : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white'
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
    </div>
  );
};
