// @vitest-environment jsdom
/**
 * Единый фон окна (блок 1): модель, миграция прежних настроек, слои,
 * панельные переменные и контрастный щиток на светлом фоне.
 */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyLegacyPatchToBackground,
  backgroundLuminance,
  buildPanelVars,
  contrastGuardFor,
  correctionFilterFor,
  defaultBackground,
  effectiveBackgroundLuminance,
  migrateLegacyBackground,
  normalizeBackground,
  playerLargeVariant,
  relativeLuminance,
  type AppBackground,
} from '../src/shared/background';
import { createDefaultUiCustomization, normalizeUiCustomization } from '../src/shared/customization';
import { AppBackgroundLayer } from '../src/renderer/components/AppBackgroundLayer';

const rootDir = process.cwd();
const read = (rel: string) => readFileSync(join(rootDir, rel), 'utf8').replace(/\r\n/g, '\n');

const legacy = {
  themeBgColor: '#060913',
  glassBlur: true,
  cardBorderLevel: 'crisp' as const,
  waveBackground: 'aurora' as const,
  playerBackground: 'blur' as const,
  playerBackgroundDim: 55,
  accentColor: '#ff5500',
};

describe('миграция прежних настроек в модель фона', () => {
  it('цвет темы, стекло, рамка, волна и плеер переносятся без потерь', () => {
    const bg = migrateLegacyBackground({ ...legacy, glassBlur: false, cardBorderLevel: 'bright', waveBackground: 'cosmos', playerBackground: 'gradient', playerBackgroundDim: 30 });
    expect(bg.source.kind).toBe('color');
    expect(bg.source.color).toBe('#060913');
    expect(bg.panels.global.blur).toBe(0);
    expect(bg.panels.cardBorderLevel).toBe('bright');
    expect(bg.effect.kind).toBe('stars');
    expect(bg.playerLargeMode).toBe('artworkGradient');
    expect(bg.playerLargeDim).toBe(30);
  });

  it('варианты фона плеера отображаются в режимы подложки', () => {
    expect(migrateLegacyBackground({ ...legacy, playerBackground: 'blur' }).playerLargeMode).toBe('artworkBlur');
    expect(migrateLegacyBackground({ ...legacy, playerBackground: 'aurora' }).playerLargeMode).toBe('aurora');
    expect(migrateLegacyBackground({ ...legacy, playerBackground: 'solid' }).playerLargeMode).toBe('glass');
    expect(playerLargeVariant('glass')).toBe('solid');
    expect(playerLargeVariant('artworkBlur')).toBe('blur');
    expect(playerLargeVariant('artworkGradient')).toBe('gradient');
    expect(playerLargeVariant('aurora')).toBe('aurora');
  });

  it('normalize без модели фона мигрирует, с моделью — не перезаписывает', () => {
    const fromLegacy = normalizeUiCustomization({ themeMode: 'midnight', glassBlur: false, playerBackground: 'solid' });
    expect(fromLegacy.background.source.color).toBe('#060913');
    expect(fromLegacy.background.panels.global.blur).toBe(0);
    expect(fromLegacy.background.playerLargeMode).toBe('glass');
    // прежние поля сохранены рядом (старые контролы блока 1 ещё работают)
    expect(fromLegacy.glassBlur).toBe(false);
    expect(fromLegacy.playerBackground).toBe('solid');

    const custom = defaultBackground('#123456');
    custom.correction.dim = 40;
    const withBg = normalizeUiCustomization({ themeMode: 'midnight', background: custom });
    expect(withBg.background.source.color).toBe('#123456');
    expect(withBg.background.correction.dim).toBe(40);
  });

  it('дефолт совпадает с прежним видом: тёмный цвет, blur 16, opacity 60', () => {
    const bg = createDefaultUiCustomization().background;
    expect(bg.source).toMatchObject({ kind: 'color', color: '#09090d' });
    expect(bg.panels.global).toEqual({ opacity: 60, blur: 16 });
    expect(bg.playerLargeMode).toBe('artworkBlur');
    expect(bg.playerLargeDim).toBe(55);
  });

  it('старые контролы синхронизируются в модель (applyLegacyPatch)', () => {
    const bg = defaultBackground();
    const next = applyLegacyPatchToBackground(bg, { glassBlur: false, cardBorderLevel: 'subtle', waveBackground: 'cosmos', playerBackground: 'aurora', playerBackgroundDim: 20 });
    expect(next.panels.global.blur).toBe(0);
    expect(next.panels.cardBorderLevel).toBe('subtle');
    expect(next.effect.kind).toBe('stars');
    expect(next.playerLargeMode).toBe('aurora');
    expect(next.playerLargeDim).toBe(20);
    // исходная модель не тронута
    expect(bg.panels.global.blur).toBe(16);
  });
});

describe('normalizeBackground: границы и валидация', () => {
  it('клампит масштаб, размытие, затемнение и оттенок', () => {
    const bg = normalizeBackground(
      { position: { scale: 999, x: -999 }, correction: { blur: 999, dim: 999, hue: 999, brightness: 5, saturation: 999 } },
      defaultBackground()
    );
    expect(bg.position.scale).toBe(300);
    expect(bg.position.x).toBe(-50);
    expect(bg.correction.blur).toBe(40);
    expect(bg.correction.dim).toBe(90);
    expect(bg.correction.hue).toBe(180);
    expect(bg.correction.brightness).toBe(50);
    expect(bg.correction.saturation).toBe(200);
  });

  it('градиент: только hex-стопы 2..4, url только https', () => {
    const bg = normalizeBackground(
      { source: { kind: 'url', src: 'http://example.com/a.png', gradient: { angle: 90, stops: ['#111111', 'red', '#222222', '#333333', '#444444'] } } },
      defaultBackground()
    );
    expect(bg.source.src).toBe('');
    expect(bg.source.gradient.stops).toEqual(['#111111', '#222222', '#333333', '#444444']);
    expect(bg.source.gradient.angle).toBe(90);
  });

  it('битый вход даёт копию фолбэка', () => {
    const fb = defaultBackground('#123456');
    expect(normalizeBackground('garbage', fb)).toEqual(fb);
    expect(normalizeBackground(null, fb)).toEqual(fb);
  });
});

describe('панельные переменные и контраст', () => {
  it('тёмный фон: базовые альфы, щиток не нужен', () => {
    const bg = defaultBackground('#09090d');
    const vars = buildPanelVars(bg, 'rgba(12, 12, 18, 0.85)');
    expect(vars['--panel-cards-bg']).toBe('rgba(255, 255, 255, 0.055)');
    expect(vars['--panel-cards-blur']).toBe('blur(16px)');
    expect(vars['--panel-sidebar-bg']).toBe('rgba(12, 12, 18, 0.85)');
    expect(contrastGuardFor(bg).scrimAlpha).toBe(0);
  });

  it('blur=0: backdrop отключается, непрозрачность усиливается', () => {
    const bg = defaultBackground('#09090d');
    bg.panels.global.blur = 0;
    const vars = buildPanelVars(bg, 'rgba(12, 12, 18, 0.85)');
    expect(vars['--panel-cards-blur']).toBe('none');
    expect(vars['--panel-cards-bg']).toBe('rgba(255, 255, 255, 0.121)');
  });

  it('переопределение поверхности главнее глобального стекла', () => {
    const bg = defaultBackground('#09090d');
    bg.panels.overrides.rows = { opacity: 100, blur: 24 };
    const vars = buildPanelVars(bg, 'rgba(12, 12, 18, 0.85)');
    expect(vars['--panel-rows-blur']).toBe('blur(24px)');
    // 0.055 * (100/60) = 0.0916..
    expect(vars['--panel-rows-bg']).toMatch(/^rgba\(255, 255, 255, 0\.09\d?\)$/);
    expect(vars['--panel-cards-blur']).toBe('blur(16px)');
  });

  it('светлый фон: щиток доводит яркость под текстом до целевой, панели усиливаются', () => {
    const bg = defaultBackground('#f5f0e6');
    const guard = contrastGuardFor(bg);
    expect(guard.scrimAlpha).toBeGreaterThan(0.7);
    expect(guard.panelBoost).toBeGreaterThan(1.5);
    const afterScrim = effectiveBackgroundLuminance(bg) * (1 - guard.scrimAlpha);
    expect(afterScrim).toBeLessThanOrEqual(0.16);
    const vars = buildPanelVars(bg, 'rgba(12, 12, 18, 0.85)');
    expect(vars['--panel-cards-bg']).not.toBe('rgba(255, 255, 255, 0.055)');
  });

  it('яркость WCAG: чёрный 0, белый 1', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5);
    expect(backgroundLuminance(defaultBackground('#000000'))).toBe(0);
  });

  it('фильтр коррекции собирается из ненулевых частей', () => {
    const bg = defaultBackground();
    expect(correctionFilterFor(bg.correction)).toBe('none');
    bg.correction = { blur: 12, dim: 0, brightness: 120, saturation: 80, hue: -30, vignette: 0, grain: 0 };
    expect(correctionFilterFor(bg.correction)).toBe('blur(12px) brightness(1.2) saturate(0.8) hue-rotate(-30deg)');
  });
});

describe('слой фона: порядок слоёв и поверхности в коде', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('рендерится под интерфейсом: картинка → эффект → затемнение, без pointer events', () => {
    const bg: AppBackground = defaultBackground();
    bg.correction.vignette = 40;
    bg.correction.grain = 30;
    act(() => root.render(createElement(AppBackgroundLayer, { background: bg, trackArtworkUrl: null, fallbackColor: '#09090d' })));
    const layer = host.querySelector('[data-app-background]');
    expect(layer).toBeTruthy();
    expect(layer?.getAttribute('aria-hidden')).toBe('true');
    const kids = Array.from(layer!.children).map((el) => (el as HTMLElement).className);
    expect(kids[0]).toContain('app-bg-picture');
    expect(kids[1]).toContain('app-bg-effect');
    expect(kids[kids.length - 1]).toContain('app-bg-shade');
    expect(kids.some((c) => c.includes('app-bg-vignette'))).toBe(true);
    expect(kids.some((c) => c.includes('app-bg-grain'))).toBe(true);
  });

  it('источник «трек» без обложки показывает подложку темы', () => {
    const bg = defaultBackground('#101018');
    bg.source.kind = 'track';
    act(() => root.render(createElement(AppBackgroundLayer, { background: bg, trackArtworkUrl: null, fallbackColor: '#09090d' })));
    const pic = host.querySelector('.app-bg-picture') as HTMLElement;
    expect(pic.style.backgroundImage).toBe('');
    expect(pic.style.backgroundColor).toBe('rgb(9, 9, 13)');
  });

  it('CSS: слой и панельные переменные на месте, вложенный backdrop-filter убран', () => {
    const css = read('src/renderer/styles.css');
    expect(css).toContain('.app-bg-picture');
    expect(css).toContain('isolation: isolate');
    expect(css).toContain('--panel-cards-bg');
    expect(css).toContain('.app-sidebar { background: var(--panel-sidebar-bg)');
    expect(css).toContain('.app-titlebar::before');
    expect(css).toContain('.app-playerbar { background: var(--panel-player-bottom-bg)');
    expect(css).toContain('.mini-surface { background: var(--panel-miniplayer-bg)');
    // чип волны внутри стеклянной карточки героя: собственный blur не повторяем
    const chip = /\.wave-chip \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(chip).not.toContain('backdrop-filter');
    const feedBtn = css.match(/\.feed-controls button:last-child \{[^}]*\}/)?.[0] ?? '';
    expect(feedBtn).not.toContain('backdrop-filter');
    // диалоги почти непрозрачные
    expect(css).toContain('.app-dialog { background:color-mix(in srgb, var(--bg-elevated) 94%, transparent)');
  });

  it('App подключает модель: переменные, слой, производные волны и плеера', () => {
    const app = read('src/renderer/App.tsx');
    expect(app).toContain('<AppBackgroundLayer');
    expect(app).toContain('buildPanelVars(uiCustomization.background');
    expect(app).toContain("effect.kind === 'stars' ? 'cosmos' : 'aurora'");
    expect(app).toContain('playerLargeVariant(uiCustomization.background.playerLargeMode)');
  });
});
