/**
 * Единая модель фона окна (блок 1: слои и поверхности).
 *
 * Слои снизу вверх: картинка → коррекция → эффект → затемнение → интерфейс.
 * Старые настройки (playerBackground, waveBackground, glassBlur,
 * cardBorderLevel) мигрируют в эту модель один раз при нормализации и
 * дальше редактируются через неё (см. migrateLegacyBackground).
 */
import type { CardBorderLevel, PlayerBackground, WaveBackground } from './customization';

export type BgSourceKind = 'color' | 'gradient' | 'image' | 'url' | 'track';
export type BgFit = 'fill' | 'contain' | 'tile';
export type BgEffectKind = 'none' | 'aurora' | 'particles' | 'stars' | 'waves' | 'rain';
export type BgPlayerLargeMode = 'glass' | 'artworkBlur' | 'artworkGradient' | 'aurora';
export type BgSurfaceKey = 'sidebar' | 'header' | 'cards' | 'rows' | 'playerBottom' | 'playerLarge' | 'miniPlayer';

export interface BgGradient {
  angle: number;
  stops: string[];
}

export interface BgSource {
  kind: BgSourceKind;
  color: string;
  gradient: BgGradient;
  /** data-URL (image) или https-ссылка (url); для track не используется. */
  src: string;
  /** Средняя яркость картинки 0..1, если посчитана (блок 3). */
  avgLuminance?: number;
}

export interface BgPosition {
  /** Смещение, проценты -50..50 (50 = центр). */
  x: number;
  y: number;
  /** Масштаб 100..300 (%). */
  scale: number;
  fit: BgFit;
  flipX: boolean;
  flipY: boolean;
}

export interface BgCorrection {
  /** Размытие, px 0..40. */
  blur: number;
  /** Затемнение поверх эффекта, % 0..90. */
  dim: number;
  /** Яркость % 50..150. */
  brightness: number;
  /** Насыщенность % 0..200. */
  saturation: number;
  /** Оттенок, градусы -180..180. */
  hue: number;
  /** Виньетка % 0..100. */
  vignette: number;
  /** Зерно % 0..100. */
  grain: number;
}

export interface BgEffect {
  kind: BgEffectKind;
  /** Сила % 0..100. */
  strength: number;
  /** Скорость % 10..300. */
  speed: number;
  color: string;
}

export interface BgSurfaceGlass {
  /** Непрозрачность стекла % 0..100 (60 = прежний вид). */
  opacity: number;
  /** Размытие стекла, px 0..40 (0 = без размытия). */
  blur: number;
}

export interface BgPanels {
  global: BgSurfaceGlass;
  cardBorderLevel: CardBorderLevel;
  overrides: Partial<Record<BgSurfaceKey, BgSurfaceGlass>>;
}

export interface AppBackground {
  source: BgSource;
  position: BgPosition;
  correction: BgCorrection;
  effect: BgEffect;
  panels: BgPanels;
  /** Режим подложки большого плеера поверх оконного фона. */
  playerLargeMode: BgPlayerLargeMode;
  /** Затемнение подложки большого плеера % 0..80 (прежний playerBackgroundDim). */
  playerLargeDim: number;
  /** Акцент взят из картинки фона (ставится кнопкой в редакторе). */
  accentFromImage: boolean;
}

export const BG_SOURCE_KINDS: readonly BgSourceKind[] = ['color', 'gradient', 'image', 'url', 'track'];
export const BG_FITS: readonly BgFit[] = ['fill', 'contain', 'tile'];
export const BG_EFFECT_KINDS: readonly BgEffectKind[] = ['none', 'aurora', 'particles', 'stars', 'waves', 'rain'];
export const BG_PLAYER_LARGE_MODES: readonly BgPlayerLargeMode[] = ['glass', 'artworkBlur', 'artworkGradient', 'aurora'];
export const BG_SURFACE_KEYS: readonly BgSurfaceKey[] = ['sidebar', 'header', 'cards', 'rows', 'playerBottom', 'playerLarge', 'miniPlayer'];

/** Предел длины src картинки (data-URL) в настройках: ~12 МБ изображения. */
export const BG_SRC_MAX_CHARS = 16_000_000;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clampNum(v: unknown, fallback: number, min: number, max: number, round = true): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const r = round ? Math.round(n) : n;
  return Math.min(max, Math.max(min, r));
}

function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim());
}

function normHex(v: unknown, fallback: string): string {
  return isHexColor(v) ? (v as string).trim().toLowerCase() : fallback;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export function defaultBackground(color = '#09090d', accent = '#ff5500'): AppBackground {
  return {
    source: {
      kind: 'color',
      color: normHex(color, '#09090d'),
      gradient: { angle: 135, stops: ['#14101f', '#09090d', '#131a26'] },
      src: '',
    },
    position: { x: 0, y: 0, scale: 100, fit: 'fill', flipX: false, flipY: false },
    correction: { blur: 0, dim: 0, brightness: 100, saturation: 100, hue: 0, vignette: 0, grain: 0 },
    effect: { kind: 'none', strength: 60, speed: 100, color: normHex(accent, '#ff5500') },
    panels: { global: { opacity: 60, blur: 16 }, cardBorderLevel: 'crisp', overrides: {} },
    playerLargeMode: 'artworkBlur',
    playerLargeDim: 55,
    accentFromImage: false,
  };
}

export interface LegacyBackgroundFields {
  /** Фон темы поверхности (bgBase): становится цветом фона по умолчанию. */
  themeBgColor: string;
  glassBlur: boolean;
  cardBorderLevel: CardBorderLevel;
  waveBackground: WaveBackground;
  playerBackground: PlayerBackground;
  playerBackgroundDim: number;
  accentColor: string;
}

const PLAYER_MODE_FROM_LEGACY: Record<PlayerBackground, BgPlayerLargeMode> = {
  blur: 'artworkBlur',
  gradient: 'artworkGradient',
  aurora: 'aurora',
  solid: 'glass',
};

/** Миграция прежних фона плеера/волны/стекла/рамок в единую модель. */
export function migrateLegacyBackground(legacy: LegacyBackgroundFields): AppBackground {
  const bg = defaultBackground(legacy.themeBgColor, legacy.accentColor);
  bg.panels.global.blur = legacy.glassBlur ? 16 : 0;
  bg.panels.cardBorderLevel = legacy.cardBorderLevel;
  bg.effect.kind = legacy.waveBackground === 'cosmos' ? 'stars' : 'aurora';
  bg.playerLargeMode = PLAYER_MODE_FROM_LEGACY[legacy.playerBackground] ?? 'artworkBlur';
  bg.playerLargeDim = clampNum(legacy.playerBackgroundDim, 55, 0, 80);
  return bg;
}

/** Обратное отображение для компонента большого плеера. */
export function playerLargeVariant(mode: BgPlayerLargeMode): PlayerBackground {
  switch (mode) {
    case 'artworkGradient':
      return 'gradient';
    case 'aurora':
      return 'aurora';
    case 'glass':
      return 'solid';
    case 'artworkBlur':
    default:
      return 'blur';
  }
}

/**
 * Синхронизация прежних полей настроек в модель фона: блок 1 ещё показывает
 * старые контролы, они правят и прежнее поле, и модель, чтобы вид не расходился.
 */
export function applyLegacyPatchToBackground(bg: AppBackground, patch: Record<string, unknown>): AppBackground {
  const next = clone(bg);
  if (typeof patch.glassBlur === 'boolean') {
    next.panels.global.blur = patch.glassBlur ? 16 : 0;
  }
  if (patch.cardBorderLevel === 'subtle' || patch.cardBorderLevel === 'bright' || patch.cardBorderLevel === 'crisp') {
    next.panels.cardBorderLevel = patch.cardBorderLevel;
  }
  if (patch.waveBackground === 'cosmos' || patch.waveBackground === 'aurora') {
    next.effect.kind = patch.waveBackground === 'cosmos' ? 'stars' : 'aurora';
  }
  if (typeof patch.playerBackground === 'string') {
    const mode = PLAYER_MODE_FROM_LEGACY[patch.playerBackground as PlayerBackground];
    if (mode) next.playerLargeMode = mode;
  }
  if (typeof patch.playerBackgroundDim === 'number') {
    next.playerLargeDim = clampNum(patch.playerBackgroundDim, next.playerLargeDim, 0, 80);
  }
  return next;
}

function normalizeSurfaceGlass(v: unknown, fallback: BgSurfaceGlass): BgSurfaceGlass {
  if (!isRecord(v)) return { ...fallback };
  return {
    opacity: clampNum(v.opacity, fallback.opacity, 0, 100),
    blur: clampNum(v.blur, fallback.blur, 0, 40),
  };
}

export function normalizeBackground(input: unknown, fallback: AppBackground): AppBackground {
  if (!isRecord(input)) return clone(fallback);
  const src = isRecord(input.source) ? input.source : {};
  const kind = (BG_SOURCE_KINDS as readonly string[]).includes(src.kind as string) ? (src.kind as BgSourceKind) : fallback.source.kind;

  const grad = isRecord(src.gradient) ? src.gradient : {};
  const gradStopsRaw = Array.isArray(grad.stops) ? grad.stops.filter(isHexColor).map((s) => (s as string).toLowerCase()) : [];
  const gradStops = gradStopsRaw.length >= 2 ? gradStopsRaw.slice(0, 4) : [...fallback.source.gradient.stops];
  const gradient: BgGradient = {
    angle: clampNum(grad.angle, fallback.source.gradient.angle, 0, 360),
    stops: gradStops,
  };

  let srcStr = typeof src.src === 'string' && src.src.length <= BG_SRC_MAX_CHARS ? src.src : '';
  if (kind === 'url' && srcStr && !/^https:\/\//i.test(srcStr)) srcStr = '';

  const source: BgSource = {
    kind,
    color: normHex(src.color, fallback.source.color),
    gradient,
    src: srcStr,
  };
  const avg = typeof src.avgLuminance === 'number' && Number.isFinite(src.avgLuminance)
    ? Math.min(1, Math.max(0, src.avgLuminance))
    : undefined;
  if (avg !== undefined) source.avgLuminance = avg;

  const pos = isRecord(input.position) ? input.position : {};
  const position: BgPosition = {
    x: clampNum(pos.x, fallback.position.x, -50, 50),
    y: clampNum(pos.y, fallback.position.y, -50, 50),
    scale: clampNum(pos.scale, fallback.position.scale, 100, 300),
    fit: (BG_FITS as readonly string[]).includes(pos.fit as string) ? (pos.fit as BgFit) : fallback.position.fit,
    flipX: typeof pos.flipX === 'boolean' ? pos.flipX : fallback.position.flipX,
    flipY: typeof pos.flipY === 'boolean' ? pos.flipY : fallback.position.flipY,
  };

  const cor = isRecord(input.correction) ? input.correction : {};
  const correction: BgCorrection = {
    blur: clampNum(cor.blur, fallback.correction.blur, 0, 40),
    dim: clampNum(cor.dim, fallback.correction.dim, 0, 90),
    brightness: clampNum(cor.brightness, fallback.correction.brightness, 50, 150),
    saturation: clampNum(cor.saturation, fallback.correction.saturation, 0, 200),
    hue: clampNum(cor.hue, fallback.correction.hue, -180, 180),
    vignette: clampNum(cor.vignette, fallback.correction.vignette, 0, 100),
    grain: clampNum(cor.grain, fallback.correction.grain, 0, 100),
  };

  const eff = isRecord(input.effect) ? input.effect : {};
  const effect: BgEffect = {
    kind: (BG_EFFECT_KINDS as readonly string[]).includes(eff.kind as string) ? (eff.kind as BgEffectKind) : fallback.effect.kind,
    strength: clampNum(eff.strength, fallback.effect.strength, 0, 100),
    speed: clampNum(eff.speed, fallback.effect.speed, 10, 300),
    color: normHex(eff.color, fallback.effect.color),
  };

  const panelsIn = isRecord(input.panels) ? input.panels : {};
  const overridesIn = isRecord(panelsIn.overrides) ? panelsIn.overrides : {};
  const overrides: Partial<Record<BgSurfaceKey, BgSurfaceGlass>> = {};
  for (const key of BG_SURFACE_KEYS) {
    if (key in overridesIn) {
      overrides[key] = normalizeSurfaceGlass(overridesIn[key], normalizeSurfaceGlass(panelsIn.global, fallback.panels.global));
    }
  }
  const panels: BgPanels = {
    global: normalizeSurfaceGlass(panelsIn.global, fallback.panels.global),
    cardBorderLevel:
      panelsIn.cardBorderLevel === 'subtle' || panelsIn.cardBorderLevel === 'bright' || panelsIn.cardBorderLevel === 'crisp'
        ? panelsIn.cardBorderLevel
        : fallback.panels.cardBorderLevel,
    overrides,
  };

  return {
    source,
    position,
    correction,
    effect,
    panels,
    playerLargeMode: (BG_PLAYER_LARGE_MODES as readonly string[]).includes(input.playerLargeMode as string)
      ? (input.playerLargeMode as BgPlayerLargeMode)
      : fallback.playerLargeMode,
    playerLargeDim: clampNum(input.playerLargeDim, fallback.playerLargeDim, 0, 80),
    accentFromImage: typeof input.accentFromImage === 'boolean' ? input.accentFromImage : fallback.accentFromImage,
  };
}

/** Относительная яркость WCAG по hex-цвету. */
export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** Средняя яркость источника фона без учёта коррекции. */
export function backgroundLuminance(bg: AppBackground): number {
  switch (bg.source.kind) {
    case 'color':
      return relativeLuminance(bg.source.color);
    case 'gradient': {
      const stops = bg.source.gradient.stops;
      if (!stops.length) return 0;
      return stops.reduce((sum, s) => sum + relativeLuminance(s), 0) / stops.length;
    }
    case 'image':
    case 'url':
    case 'track':
      return bg.source.avgLuminance ?? 0.3;
    default:
      return 0;
  }
}

/** Яркость после коррекции: яркость и затемнение картинки меняют среднюю яркость линейно (приближение). */
export function effectiveBackgroundLuminance(bg: AppBackground): number {
  const lum = backgroundLuminance(bg) * (bg.correction.brightness / 100);
  const dimmed = lum * (1 - bg.correction.dim / 100);
  return Math.min(1, Math.max(0, dimmed));
}

export interface ContrastGuard {
  /** Непрозрачность чёрного щитка поверх фона 0..0.88. */
  scrimAlpha: number;
  /** Множитель непрозрачности стеклянных панелей ≥1 на светлом фоне. */
  panelBoost: number;
  /** Целевая яркость под текстом интерфейса. */
  targetLuminance: number;
}

/**
 * Контраст ≥4.5:1 для светлого текста: на светлом фоне щиток доводит
 * эффективную яркость фона до ~0.15, панели дополнительно усиливаются.
 */
export function contrastGuardFor(bg: AppBackground): ContrastGuard {
  const targetLuminance = 0.15;
  const lum = effectiveBackgroundLuminance(bg);
  if (lum <= 0.18) return { scrimAlpha: 0, panelBoost: 1, targetLuminance };
  const scrimAlpha = Math.min(0.88, 1 - targetLuminance / lum);
  const panelBoost = 1 + Math.min(0.9, (lum - 0.18) * 1.6);
  return { scrimAlpha, panelBoost, targetLuminance };
}

/** CSS-градиент источника. */
export function gradientCssFor(bg: AppBackground): string {
  const { angle, stops } = bg.source.gradient;
  return `linear-gradient(${angle}deg, ${stops.join(', ')})`;
}

/** Фильтр коррекции картинки; `none`, если всё по умолчанию. */
export function correctionFilterFor(c: BgCorrection): string {
  const parts: string[] = [];
  if (c.blur > 0) parts.push(`blur(${c.blur}px)`);
  if (c.brightness !== 100) parts.push(`brightness(${c.brightness / 100})`);
  if (c.saturation !== 100) parts.push(`saturate(${c.saturation / 100})`);
  if (c.hue !== 0) parts.push(`hue-rotate(${c.hue}deg)`);
  return parts.length ? parts.join(' ') : 'none';
}

interface SurfaceBase {
  rgb: string;
  alpha: number;
}

function parseRgba(color: string, fallback: SurfaceBase): SurfaceBase {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(color);
  if (!m) return fallback;
  return { rgb: `${m[1]}, ${m[2]}, ${m[3]}`, alpha: m[4] !== undefined ? Math.min(1, Math.max(0, parseFloat(m[4]))) : 1 };
}

/**
 * CSS-переменные стеклянных панелей: общие настройки + переопределения
 * поверхностей, усиленные контрастным щитком на светлом фоне.
 */
export function buildPanelVars(bg: AppBackground, sidebarThemeColor: string): Record<string, string> {
  const guard = contrastGuardFor(bg);
  const sidebarBase = parseRgba(sidebarThemeColor, { rgb: '12, 12, 18', alpha: 0.85 });
  const bases: Record<BgSurfaceKey, SurfaceBase> = {
    sidebar: sidebarBase,
    header: { rgb: '255, 255, 255', alpha: 0.04 },
    cards: { rgb: '255, 255, 255', alpha: 0.055 },
    rows: { rgb: '255, 255, 255', alpha: 0.055 },
    playerBottom: { rgb: '255, 255, 255', alpha: 0.055 },
    playerLarge: { rgb: '255, 255, 255', alpha: 0.07 },
    miniPlayer: { rgb: '255, 255, 255', alpha: 0.06 },
  };
  const clampAlpha = (a: number) => Math.min(0.97, Math.max(0, a));
  const vars: Record<string, string> = {};
  for (const key of BG_SURFACE_KEYS) {
    const glass = bg.panels.overrides[key] ?? bg.panels.global;
    const base = bases[key];
    let alpha = base.alpha * (glass.opacity / 60) * guard.panelBoost;
    if (glass.blur === 0) alpha *= 2.2;
    alpha = clampAlpha(alpha);
    vars[`--panel-${key}-bg`] = `rgba(${base.rgb}, ${Number(alpha.toFixed(3))})`;
    if (key === 'cards') {
      vars['--panel-cards-bg-strong'] = `rgba(${base.rgb}, ${Number(clampAlpha(alpha * 1.6).toFixed(3))})`;
    }
    vars[`--panel-${key}-blur`] = glass.blur > 0 ? `blur(${glass.blur}px)` : 'none';
  }
  return vars;
}
