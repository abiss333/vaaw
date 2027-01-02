import React from 'react';
import { AudioWaveform, Layers, Palette, Plus, SlidersHorizontal } from 'lucide-react';
import {
  ACCENT_PRESETS,
  PLAYER_BACKGROUND_DIM_MAX,
  QUICK_THEME_BUNDLES,
  SURFACE_THEMES,
  type PlayerBackground as PlayerBackgroundVariant,
  type QuickThemeBundle,
  type SurfaceThemeId,
  type UiCustomizationSettings,
} from '../../shared/customization';
import { PlayerBackground } from './PlayerBackground';
import { applyLegacyPatchToBackground } from '../../shared/background';
import { isPseudoEnabled, nativeLanguageName, sortedSupportedLanguages, PSEUDO_LANGUAGE } from '../../i18n';
import { t } from '../../i18n';
import { Card, Row } from './SectionCard';
import { Segmented } from './Segmented';
import { Toggle } from './Toggle';
import { Tooltip } from './Tooltip';
import { Dropdown } from './Dropdown';

export interface AppearanceSectionProps {
  value: UiCustomizationSettings;
  onChange: (next: UiCustomizationSettings) => void;
  /** Текущий язык интерфейса (undefined/«auto» = автоматически). */
  language?: string;
  /** Сменить язык: сохраняет настройку и применяет сразу. */
  onLanguageChange: (language: string) => void | Promise<void>;
}

// Образец обложки для превью фона плеера (SVG вместо внешней картинки).
const PLAYER_BG_PREVIEW_ART =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f59e0b"/><stop offset="0.55" stop-color="#ec4899"/><stop offset="1" stop-color="#3b82f6"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="108" cy="112" r="60" fill="#ffffff" opacity="0.85"/><circle cx="202" cy="190" r="42" fill="#111827" opacity="0.5"/></svg>'
  );

const patchMatches = (value: UiCustomizationSettings, patch: QuickThemeBundle['patch']): boolean =>
  (Object.entries(patch) as Array<[keyof UiCustomizationSettings, UiCustomizationSettings[keyof UiCustomizationSettings]]>)
    .every(([key, v]) => value[key] === v);

const Caption: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">{children}</p>
);

/**
 * Раздел «Внешний вид» (этап C): три карточки в общей системе настроек, одна
 * колонка; изменения применяются сразу (превью не нужно — видно в интерфейсе).
 * Сброс оформления — в шапке страницы настроек рядом с «Сохранено».
 */
export const AppearanceSection: React.FC<AppearanceSectionProps> = ({ value, onChange, language, onLanguageChange }) => {
  const accent = value.accentColor;
  const update = (patch: Partial<UiCustomizationSettings>) =>
    onChange({
      ...value,
      ...patch,
      background: value.background
        ? applyLegacyPatchToBackground(value.background, patch as Record<string, unknown>)
        : value.background,
    });

  const isCustomAccent = !ACCENT_PRESETS.some((p) => p.color.toLowerCase() === accent.toLowerCase());

  const languageOptions: Array<{ code: string; label: string }> = [
    { code: 'auto', label: t('settings.languageAuto') },
    ...sortedSupportedLanguages().map((def) => ({ code: def.code, label: nativeLanguageName(def.code) })),
    ...(isPseudoEnabled() && import.meta.env.DEV
      ? [{ code: PSEUDO_LANGUAGE, label: nativeLanguageName(PSEUDO_LANGUAGE) }]
      : []),
  ];
  const languageValue = !language || language === 'auto' ? 'auto' : language;

  return (
    <div className="space-y-6">
      {/* ===== Стиль ===== */}
      <Card title={t('settings.appearanceStyleCard')} Icon={Palette} accent={accent}>
        <div className="space-y-5 px-4 py-4">
          <div>
            <Caption>{t('settings.presetStyles')}</Caption>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {QUICK_THEME_BUNDLES.map((bundle) => {
                const selected = patchMatches(value, bundle.patch);
                return (
                  <button
                    key={bundle.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => update(bundle.patch)}
                    className="glass-inset flex h-[3.5rem] flex-col items-start justify-center gap-1.5 rounded-xl px-3 text-left cursor-pointer transition hover:bg-[rgba(0,0,0,0.32)]"
                    style={selected ? { borderColor: 'var(--wc-accent-border)', boxShadow: 'inset 0 0 0 1px var(--wc-accent-border)' } : undefined}
                  >
                    <span className="flex gap-1.5" aria-hidden="true">
                      {bundle.dots.map((dot, i) => (
                        <i key={i} className="block h-2.5 w-2.5 rounded-full" style={{ background: dot }} />
                      ))}
                    </span>
                    <span className="max-w-full truncate text-[12px] font-semibold text-zinc-100">{bundle.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <Caption>{t('settings.accentColorTitle')}</Caption>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const selected = accent.toLowerCase() === preset.color.toLowerCase();
                return (
                  <Tooltip key={preset.id} label={preset.name}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={preset.name}
                      onClick={() => update({ accentColor: preset.color })}
                      className="flex h-8 w-8 items-center justify-center rounded-full cursor-pointer transition hover:brightness-110"
                      style={selected
                        ? { outline: '2px solid var(--wc-accent)', outlineOffset: 2 }
                        : { border: '1px solid rgba(255,255,255,0.18)' }}
                    >
                      <span className="block h-5 w-5 rounded-full" style={{ background: preset.color }} />
                    </button>
                  </Tooltip>
                );
              })}
              <Tooltip label={isCustomAccent ? accent.toUpperCase() : t('settings.customAccentColor')}>
                <label
                  title={t('settings.customAccentColor')}
                  className="relative flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/[0.14] transition hover:brightness-110"
                  style={isCustomAccent ? { background: accent, outline: '2px solid var(--wc-accent)', outlineOffset: 2 } : undefined}
                >
                  {!isCustomAccent && <Plus className="h-4 w-4 text-zinc-300" aria-hidden="true" />}
                  <input
                    type="color"
                    value={accent}
                    onChange={(e) => update({ accentColor: e.target.value })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    aria-label={t('settings.customAccentColor')}
                  />
                </label>
              </Tooltip>
              {isCustomAccent && (
                <span className="text-[11px] font-mono text-zinc-400">{accent.toUpperCase()}</span>
              )}
            </div>
          </div>

          <div>
            <Caption>{t('settings.backgroundTheme')}</Caption>
            <Segmented<SurfaceThemeId>
              label={t('settings.backgroundTheme')}
              value={value.themeMode}
              onChange={(themeMode) => update({ themeMode })}
              options={SURFACE_THEMES.map((theme) => ({ value: theme.id, label: theme.name }))}
            />
          </div>
        </div>
      </Card>

      {/* ===== Интерфейс ===== */}
      <Card title={t('settings.appearanceInterfaceCard')} Icon={SlidersHorizontal} accent={accent}>
        <Row title={t('settings.uiScale')}>
          <Segmented
            label={t('settings.uiScale')}
            value={value.fontScale}
            onChange={(fontScale) => update({ fontScale })}
            className="w-64 sm:w-72"
            options={[
              { value: 'compact', label: t('settings.scaleCompact') },
              { value: 'normal', label: t('settings.scaleNormal') },
              { value: 'large', label: t('settings.scaleLarge') },
            ]}
          />
        </Row>
        <Row title={t('settings.rowDensity')}>
          <Segmented
            label={t('settings.rowDensity')}
            value={value.density}
            onChange={(density) => update({ density })}
            className="w-64 sm:w-72"
            options={[
              { value: 'comfortable', label: t('settings.densityComfortable') },
              { value: 'compact', label: t('settings.densityCompact') },
            ]}
          />
        </Row>
        <Row title={t('settings.rowOutline')}>
          <Segmented
            label={t('settings.rowOutline')}
            value={value.cardBorderLevel}
            onChange={(cardBorderLevel) => update({ cardBorderLevel })}
            className="w-64 sm:w-72"
            options={[
              { value: 'subtle', label: t('settings.borderSubtle') },
              { value: 'crisp', label: t('settings.borderCrisp') },
              { value: 'bright', label: t('settings.borderBright') },
            ]}
          />
        </Row>
        <Row title={t('settings.language')}>
          <Dropdown
            value={languageValue}
            ariaLabel={t('settings.language')}
            className="w-64 sm:w-72"
            options={languageOptions.map((option) => ({ value: option.code, label: option.label }))}
            onChange={(code) => void onLanguageChange(code)}
          />
        </Row>
        <Row title={t('settings.floatingRailTitle')}>
          <Toggle
            on={value.floatingSidebar}
            onChange={(floatingSidebar) => update({ floatingSidebar })}
            label={t('settings.floatingRailTitle')}
            accent={accent}
          />
        </Row>
        <Row title={t('settings.frostedTitle')}>
          <Toggle
            on={value.glassBlur}
            onChange={(glassBlur) => update({ glassBlur })}
            label={t('settings.frostedTitle')}
            accent={accent}
          />
        </Row>
        <Row title={t('settings.glowTitle')}>
          <Toggle
            on={value.adaptiveGlow}
            onChange={(adaptiveGlow) => update({ adaptiveGlow })}
            label={t('settings.glowTitle')}
            accent={accent}
          />
        </Row>
      </Card>

      {/* ===== Волна ===== */}
      <Card title={t('settings.appearanceWaveCard')} Icon={AudioWaveform} accent={accent}>
        <Row title={t('settings.waveStyle')}>
          <Segmented
            label={t('settings.waveStyle')}
            value={value.waveformStyle}
            onChange={(waveformStyle) => update({ waveformStyle })}
            className="w-64 sm:w-72"
            options={[
              { value: 'mirrored', label: t('settings.waveMirrored') },
              { value: 'classic', label: t('settings.waveClassic') },
              { value: 'minimal', label: t('settings.waveMinimal') },
            ]}
          />
        </Row>
        <Row title={t('settings.waveBackground')}>
          <Segmented
            label={t('settings.waveBackground')}
            value={value.waveBackground}
            onChange={(waveBackground) => update({ waveBackground })}
            className="w-64 sm:w-72"
            options={[
              { value: 'aurora', label: t('settings.waveBackgroundAurora') },
              { value: 'cosmos', label: t('settings.waveBackgroundCosmos') },
            ]}
          />
        </Row>
      </Card>

      {/* ===== Большой плеер ===== */}
      <Card title={t('settings.playerBackgroundTitle')} Icon={Layers} accent={accent}>
        <div className="space-y-4 px-4 py-4">
          <Segmented<PlayerBackgroundVariant>
            label={t('settings.playerBackgroundTitle')}
            value={value.playerBackground}
            onChange={(playerBackground) => update({ playerBackground })}
            options={[
              { value: 'blur', label: t('settings.playerBackgroundBlur') },
              { value: 'gradient', label: t('settings.playerBackgroundGradient') },
              { value: 'aurora', label: t('settings.playerBackgroundAurora') },
              { value: 'solid', label: t('settings.playerBackgroundSolid') },
            ]}
          />
          {/* Превью — тот же компонент, что в большом плеере: выбор применяется сразу */}
          <div className="relative h-32 w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[var(--bg-base)]">
            <PlayerBackground
              artworkUrl={PLAYER_BG_PREVIEW_ART}
              variant={value.playerBackground}
              dim={value.playerBackgroundDim}
              accentColor={accent}
            />
            <div className="absolute bottom-3 left-3 space-y-1.5" aria-hidden="true">
              <div className="h-2.5 w-36 rounded bg-white/70" />
              <div className="h-2 w-24 rounded bg-white/35" />
            </div>
          </div>
          <div className={`flex items-center gap-3 ${value.playerBackground === 'solid' ? 'opacity-40' : ''}`}>
            <label htmlFor="player-bg-dim" className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-[color:var(--text-muted)]">
              {t('settings.playerBackgroundDim')}
            </label>
            <input
              id="player-bg-dim"
              type="range"
              min={0}
              max={PLAYER_BACKGROUND_DIM_MAX}
              step={5}
              value={value.playerBackgroundDim}
              disabled={value.playerBackground === 'solid'}
              onChange={(e) => update({ playerBackgroundDim: Number(e.target.value) })}
              aria-label={t('settings.playerBackgroundDim')}
              className="flex-1 cursor-pointer disabled:cursor-default"
              style={{ accentColor: accent }}
            />
            <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-zinc-300">{value.playerBackgroundDim}%</span>
          </div>
        </div>
      </Card>
    </div>
  );
};
