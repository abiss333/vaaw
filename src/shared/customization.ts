import { t } from '../i18n';
import { defaultBackground, migrateLegacyBackground, normalizeBackground, type AppBackground } from './background';

export type UiDensity = 'comfortable' | 'compact';
export type CardBorderLevel = 'subtle' | 'crisp' | 'bright';
export type SurfaceThemeId = 'obsidian' | 'midnight' | 'amoled' | 'graphite';
export type WaveformStyle = 'mirrored' | 'classic' | 'minimal';
export type WaveBackground = 'aurora' | 'cosmos';
/** Фон большого плеера: размытая обложка / градиент из обложки / аврора / тёмный. */
export type PlayerBackground = 'blur' | 'gradient' | 'aurora' | 'solid';

export const PLAYER_BACKGROUNDS: readonly PlayerBackground[] = ['blur', 'gradient', 'aurora', 'solid'];

/** Затемнение фона плеера, проценты 0..80. */
export const PLAYER_BACKGROUND_DIM_DEFAULT = 55;
export const PLAYER_BACKGROUND_DIM_MAX = 80;

export function normalizePlayerBackground(value: unknown): PlayerBackground {
  return typeof value === 'string' && (PLAYER_BACKGROUNDS as readonly string[]).includes(value)
    ? (value as PlayerBackground)
    : 'blur';
}

export function normalizePlayerBackgroundDim(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : PLAYER_BACKGROUND_DIM_DEFAULT;
  return Math.max(0, Math.min(PLAYER_BACKGROUND_DIM_MAX, n));
}
export type FontScale = 'compact' | 'normal' | 'large';

export const UI_SETTINGS_TABS = ['account', 'playback', 'appearance', 'network', 'about'] as const;
export type UiSettingsTab = (typeof UI_SETTINGS_TABS)[number];

/** Вкладка настроек из сохранённых данных; неизвестная (вкладки больше нет) — undefined. */
export function normalizeSettingsTab(value: unknown): UiSettingsTab | undefined {
  return typeof value === 'string' && (UI_SETTINGS_TABS as readonly string[]).includes(value)
    ? (value as UiSettingsTab)
    : undefined;
}

export interface UiCustomizationSettings {
  accentColor: string;
  adaptiveGlow: boolean;
  density: UiDensity;
  cardBorderLevel: CardBorderLevel;
  floatingSidebar: boolean;
  lastProxyProfileId?: string;
  themeMode: SurfaceThemeId;
  waveformStyle: WaveformStyle;
  waveBackground: WaveBackground;
  /** Фон большого плеера (блок H). */
  playerBackground: PlayerBackground;
  /** Затемнение фона плеера, 0..80 процентов. */
  playerBackgroundDim: number;
  glassBlur: boolean;
  fontScale: FontScale;
  /** Единый фон окна: источник, положение, коррекция, эффект, стеклянные панели (блок 1). */
  background: AppBackground;
  /** Последняя активная вкладка настроек (восстанавливается при входе). */
  settingsTab?: UiSettingsTab;
}

export interface AccentPreset {
  id: string;
  name: string;
  color: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: 'sc-orange', get name() { return t('settings.accent.sc-orange'); }, color: '#ff5500' },
  { id: 'violet', get name() { return t('settings.accent.violet'); }, color: '#8b5cf6' },
  { id: 'cyan', get name() { return t('settings.accent.cyan'); }, color: '#06b6d4' },
  { id: 'emerald', get name() { return t('settings.accent.emerald'); }, color: '#10b981' },
  { id: 'rose', get name() { return t('settings.accent.rose'); }, color: '#f43f5e' },
  { id: 'blue', get name() { return t('settings.accent.blue'); }, color: '#3b82f6' },
  { id: 'amber', get name() { return t('settings.accent.amber'); }, color: '#f59e0b' },
  { id: 'magenta', get name() { return t('settings.accent.magenta'); }, color: '#ec4899' },
];

export interface SurfaceThemeMeta {
  id: SurfaceThemeId;
  name: string;
  bgBase: string;
  bgSidebar: string;
  bgElevated: string;
  swatch: string;
}

export const SURFACE_THEMES: SurfaceThemeMeta[] = [
  {
    id: 'obsidian',
    get name() { return t('settings.surface.obsidian'); },
    bgBase: '#09090d',
    bgSidebar: 'rgba(12, 12, 18, 0.85)',
    bgElevated: '#12121a',
    swatch: '#0c0c12',
  },
  {
    id: 'midnight',
    get name() { return t('settings.surface.midnight'); },
    bgBase: '#060913',
    bgSidebar: 'rgba(9, 14, 28, 0.86)',
    bgElevated: '#0f1629',
    swatch: '#0c152e',
  },
  {
    id: 'amoled',
    get name() { return t('settings.surface.amoled'); },
    bgBase: '#000000',
    bgSidebar: 'rgba(5, 5, 8, 0.94)',
    bgElevated: '#0a0a0f',
    swatch: '#000000',
  },
  {
    id: 'graphite',
    get name() { return t('settings.surface.graphite'); },
    bgBase: '#14151b',
    bgSidebar: 'rgba(24, 25, 32, 0.88)',
    bgElevated: '#1c1d24',
    swatch: '#191a21',
  },
];

export interface QuickThemeBundle {
  id: string;
  name: string;
  /** Три точки-превью для карточки пресета: акцент, фон, светлый тон. */
  dots: [string, string, string];
  patch: Partial<UiCustomizationSettings>;
}

export const QUICK_THEME_BUNDLES: QuickThemeBundle[] = [
  {
    id: 'classic',
    get name() { return t('settings.bundle.classic'); },
    dots: ['#ff5500', '#09090d', '#f2f2f6'],
    patch: {
      accentColor: '#ff5500',
      themeMode: 'obsidian',
      waveformStyle: 'mirrored',
      fontScale: 'normal',
      density: 'comfortable',
      cardBorderLevel: 'crisp',
      adaptiveGlow: true,
      glassBlur: true,
      floatingSidebar: false,
    },
  },
  {
    id: 'yandex-wave',
    get name() { return t('settings.bundle.yandex-wave'); },
    dots: ['#8b5cf6', '#060913', '#ec4899'],
    patch: {
      accentColor: '#8b5cf6',
      themeMode: 'midnight',
      waveformStyle: 'classic',
      fontScale: 'normal',
      density: 'comfortable',
      cardBorderLevel: 'bright',
      adaptiveGlow: true,
      glassBlur: true,
      floatingSidebar: true,
    },
  },
  {
    id: 'oled-minimal',
    get name() { return t('settings.bundle.oled-minimal'); },
    dots: ['#06b6d4', '#000000', '#10b981'],
    patch: {
      accentColor: '#06b6d4',
      themeMode: 'amoled',
      waveformStyle: 'minimal',
      fontScale: 'compact',
      density: 'compact',
      cardBorderLevel: 'subtle',
      adaptiveGlow: false,
      glassBlur: false,
      floatingSidebar: false,
    },
  },
  {
    id: 'studio-graphite',
    get name() { return t('settings.bundle.studio-graphite'); },
    dots: ['#10b981', '#14151b', '#f2f2f6'],
    patch: {
      accentColor: '#10b981',
      themeMode: 'graphite',
      waveformStyle: 'mirrored',
      fontScale: 'normal',
      density: 'comfortable',
      cardBorderLevel: 'crisp',
      adaptiveGlow: true,
      glassBlur: true,
      floatingSidebar: false,
    },
  },
];

export function getSurfaceTheme(id: SurfaceThemeId): SurfaceThemeMeta {
  return SURFACE_THEMES.find((t) => t.id === id) || SURFACE_THEMES[0];
}

export function normalizeHexColor(value: string | undefined, fallback = '#ff5500'): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return fallback;
}

/** Профиль прокси, который запомнил пользователь: строго строка ≤128 символов без пробелов/управляющих. */
export function normalizeProfileId(value: unknown, fallback: string | undefined): string | undefined {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128 || /[\s\u0000-\u001f]/.test(trimmed)) return fallback;
  return trimmed;
}

export function createDefaultUiCustomization(): UiCustomizationSettings {
  return {
    accentColor: '#ff5500',
    adaptiveGlow: true,
    density: 'comfortable',
    cardBorderLevel: 'crisp',
    floatingSidebar: false,
    lastProxyProfileId: 'singbox-vless',
    themeMode: 'obsidian',
    waveformStyle: 'mirrored',
    waveBackground: 'aurora',
    playerBackground: 'blur',
    playerBackgroundDim: PLAYER_BACKGROUND_DIM_DEFAULT,
    glassBlur: true,
    fontScale: 'normal',
    background: defaultBackground('#09090d', '#ff5500'),
  };
}

export function normalizeUiCustomization(
  input?: Partial<UiCustomizationSettings> | null
): UiCustomizationSettings {
  const defaults = createDefaultUiCustomization();
  const themeMode: SurfaceThemeId =
    input?.themeMode === 'midnight' || input?.themeMode === 'amoled' || input?.themeMode === 'graphite'
      ? input.themeMode
      : 'obsidian';
  const accentColor = normalizeHexColor(input?.accentColor, defaults.accentColor);
  const cardBorderLevel: CardBorderLevel =
    input?.cardBorderLevel === 'subtle' || input?.cardBorderLevel === 'bright' ? input.cardBorderLevel : 'crisp';
  const waveBackground: WaveBackground = input?.waveBackground === 'cosmos' ? 'cosmos' : 'aurora';
  const playerBackground = normalizePlayerBackground(input?.playerBackground);
  const playerBackgroundDim = normalizePlayerBackgroundDim(input?.playerBackgroundDim);
  const glassBlur = typeof input?.glassBlur === 'boolean' ? input.glassBlur : defaults.glassBlur;

  // Единый фон: явная модель главнее миграции; без неё прежние поля переносятся
  // в модель один раз (значения не теряются), дальше правки идут через модель.
  const migrated = migrateLegacyBackground({
    themeBgColor: getSurfaceTheme(themeMode).bgBase,
    glassBlur,
    cardBorderLevel,
    waveBackground,
    playerBackground,
    playerBackgroundDim,
    accentColor,
  });
  const background = normalizeBackground(input?.background, migrated);

  return {
    accentColor,
    // legacy-поле `logoAccent` из сохранённых настроек намеренно игнорируется:
    // цвет логотипа теперь всегда равен акцентному цвету (отдельной настройки нет).
    adaptiveGlow: typeof input?.adaptiveGlow === 'boolean' ? input.adaptiveGlow : defaults.adaptiveGlow,
    density: input?.density === 'compact' ? 'compact' : 'comfortable',
    cardBorderLevel,
    floatingSidebar: typeof input?.floatingSidebar === 'boolean' ? input.floatingSidebar : defaults.floatingSidebar,
    lastProxyProfileId: normalizeProfileId(input?.lastProxyProfileId, defaults.lastProxyProfileId),
    settingsTab: normalizeSettingsTab(input?.settingsTab),
    themeMode,
    waveformStyle:
      input?.waveformStyle === 'classic' || input?.waveformStyle === 'minimal' ? input.waveformStyle : 'mirrored',
    waveBackground,
    playerBackground,
    playerBackgroundDim,
    glassBlur,
    fontScale:
      input?.fontScale === 'compact' || input?.fontScale === 'large' ? input.fontScale : 'normal',
    background,
  };
}

/**
 * «Сбросить оформление»: всё — в дефолт, кроме запомненного профиля прокси
 * (его выбор не должен теряться от сброса темы). Чистая функция.
 */
export function resetUiCustomization(current: Pick<UiCustomizationSettings, 'lastProxyProfileId' | 'settingsTab'>): UiCustomizationSettings {
  const remembered = normalizeProfileId(current.lastProxyProfileId, createDefaultUiCustomization().lastProxyProfileId ?? 'singbox-vless');
  // Сброс оформления не трогает запомненную вкладку настроек и профиль прокси.
  return { ...createDefaultUiCustomization(), lastProxyProfileId: remembered, settingsTab: normalizeSettingsTab(current.settingsTab) };
}

/**
 * Выделение «готового стиля»: сверяем ВСЕ поля patch (акценты — без учёта регистра),
 * а не только три витринных значения — иначе пресет подсвечивается при несовпавшем blur/density/borders.
 */
export function isQuickThemeBundleSelected(bundle: QuickThemeBundle, value: UiCustomizationSettings): boolean {
  const patch = bundle.patch as Record<string, unknown>;
  for (const key of Object.keys(patch)) {
    const expected = patch[key];
    const actual = (value as unknown as Record<string, unknown>)[key];
    if (key.toLowerCase() === 'accentcolor') {
      if (String(actual ?? '').toLowerCase() !== String(expected ?? '').toLowerCase()) return false;
    } else if (actual !== expected) {
      return false;
    }
  }
  return true;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function mixWithWhite(hex: string, whiteRatio = 0.32): string {
  const clean = normalizeHexColor(hex).slice(1);
  const t = Math.max(0, Math.min(1, whiteRatio));
  const r = Math.round(parseInt(clean.slice(0, 2), 16) * (1 - t) + 255 * t);
  const g = Math.round(parseInt(clean.slice(2, 4), 16) * (1 - t) + 255 * t);
  const b = Math.round(parseInt(clean.slice(4, 6), 16) * (1 - t) + 255 * t);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}
