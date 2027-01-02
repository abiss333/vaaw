// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createDefaultUiCustomization,
  normalizePlayerBackground,
  normalizePlayerBackgroundDim,
  normalizeUiCustomization,
  resetUiCustomization,
} from '../src/shared/customization';
import { PlayerBackground } from '../src/renderer/components/PlayerBackground';

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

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

function renderBg(variant: 'blur' | 'gradient' | 'aurora' | 'solid', dim = 55) {
  act(() => root.render(createElement(PlayerBackground, {
    artworkUrl: 'https://example.com/cover-large.jpg',
    variant,
    dim,
    accentColor: '#ff5500',
  })));
}

describe('блок H: настройки фона плеера', () => {
  it('дефолт — размытая обложка с затемнением 55, мусор нормализуется', () => {
    const defaults = createDefaultUiCustomization();
    expect(defaults.playerBackground).toBe('blur');
    expect(defaults.playerBackgroundDim).toBe(55);
    expect(normalizePlayerBackground('gradient')).toBe('gradient');
    expect(normalizePlayerBackground('aurora')).toBe('aurora');
    expect(normalizePlayerBackground('solid')).toBe('solid');
    expect(normalizePlayerBackground('neon')).toBe('blur');
    expect(normalizePlayerBackground(undefined)).toBe('blur');
    expect(normalizePlayerBackgroundDim(-10)).toBe(0);
    expect(normalizePlayerBackgroundDim(999)).toBe(80);
    expect(normalizePlayerBackgroundDim(Number.NaN)).toBe(55);
    expect(normalizePlayerBackgroundDim(30)).toBe(30);
  });

  it('значения сохраняются через normalize и сбрасываются в дефолт', () => {
    const normalized = normalizeUiCustomization({ ...createDefaultUiCustomization(), playerBackground: 'aurora', playerBackgroundDim: 70 });
    expect(normalized.playerBackground).toBe('aurora');
    expect(normalized.playerBackgroundDim).toBe(70);
    const reset = resetUiCustomization(normalized);
    expect(reset.playerBackground).toBe('blur');
    expect(reset.playerBackgroundDim).toBe(55);
  });
});

describe('блок H: рендер вариантов фона', () => {
  it('blur: одна статичная копия обложки с размытием + слой затемнения', () => {
    renderBg('blur', 30);
    const img = host.querySelector('img')!;
    expect(img).toBeTruthy();
    expect(img.className).toContain('blur-2xl');
    expect(img.getAttribute('src')).toContain('t300x300');
    const overlay = [...host.querySelectorAll('div')].find((d) => (d.getAttribute('style') ?? '').includes('rgba(3, 3, 8, 0.3)'))!;
    expect(overlay).toBeTruthy();
  });

  it('gradient: градиент из палитры обложки', () => {
    renderBg('gradient');
    const layer = [...host.querySelectorAll('div')].find((d) => (d.getAttribute('style') ?? '').includes('linear-gradient(155deg'))!;
    expect(layer).toBeTruthy();
  });

  it('aurora: два светящихся пятна с анимационными классами', () => {
    renderBg('aurora');
    expect(host.querySelector('.player-aurora-blob')).toBeTruthy();
    expect(host.querySelector('.player-aurora-blob-alt')).toBeTruthy();
  });

  it('solid: ничего не рендерится (база плеера)', () => {
    renderBg('solid');
    expect(host.querySelector('img')).toBeNull();
    expect(host.firstElementChild).toBeNull();
  });
});

it('блок H: анимация авроры только при no-preference, статика при reduce', () => {
  const css = read('src/renderer/styles.css');
  const noPref = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  const blobRule = css.indexOf('.player-aurora-blob { animation: player-aurora-drift');
  expect(blobRule).toBeGreaterThan(noPref);
  expect(css).toContain('.player-aurora-blob, .player-aurora-blob-alt { animation: none !important; }');
});

it('блок H: настройка из Appearance реально идёт в плеер (App → ImmersiveNowPlaying)', () => {
  const app = read('src/renderer/App.tsx');
  expect(app).toContain('playerBackground={uiCustomization.background ? playerLargeVariant(uiCustomization.background.playerLargeMode) : uiCustomization.playerBackground}');
  expect(app).toContain('playerBackgroundDim={uiCustomization.background?.playerLargeDim ?? uiCustomization.playerBackgroundDim}');
  const nowPlaying = read('src/renderer/components/ImmersiveNowPlaying.tsx');
  expect(nowPlaying).toContain('<PlayerBackground');
  const appearance = read('src/renderer/components/AppearanceSection.tsx');
  expect(appearance).toContain("t('settings.playerBackgroundTitle')");
  expect(appearance).toContain('id="player-bg-dim"');
});
