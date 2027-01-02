// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ImmersiveWave } from '../src/renderer/components/ImmersiveWave';
import type { ScTrack } from '../src/shared/types';

const track = { id: 1, title: 'Тестовый трек', user: { id: 1, username: 'Исполнитель' }, duration: 30000, artwork_url: '' } as ScTrack;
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

function renderWave(moods: string[] = ['calm']) {
  act(() => root.render(createElement(ImmersiveWave, {
    accentColor: 'rgb(80, 90, 100)',
    waveSettings: { mood: 'calm', activity: 'any', character: 'balanced', genre: 'all', genres: [], moods },
    waveTracks: [{ track, reason: '', score: 1 }],
    loading: false, loadingMore: false,
    isPlaying: true, isWavePlaying: true, isWaveMode: true,
    likedSet: new Set<number>(), repostedSet: new Set<number>(),
    density: 'comfortable', history: [],
    onChangeSettings: vi.fn(), onStartOrToggleWave: vi.fn(), onDislikeWaveTrack: vi.fn(),
    onRefreshWave: vi.fn(), onLoadMoreWave: vi.fn(), onPlayTrack: vi.fn(),
    onTogglePlayPause: vi.fn(), onToggleLike: vi.fn(), onToggleRepost: vi.fn(),
    onAddToPlaylist: vi.fn(), onAddToQueue: vi.fn(), onOpenArtist: vi.fn(),
  })));
}

const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });

function openModal() {
  const tuneButton = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Настроить')!;
  click(tuneButton);
  return host.querySelector('[role="dialog"]')!;
}

it('блок B: подзаголовок, счётчик настроений, сворачиваемые группы, Esc и фокус-цикл', () => {
  renderWave(['calm']);
  const dialog = openModal();
  expect(dialog).toBeTruthy();
  // Краткое описание под заголовком удалено (уборка подсказок).
  expect(dialog.textContent).not.toContain('После применения волна обновится');
  // Панель не выше 80vh и является контейнером для запросов.
  const panel = dialog.firstElementChild!;
  expect(panel.className).toContain('max-h-[80vh]');
  expect(panel.className).toContain('@container');
  // Счётчик выбранных настроений.
  expect(dialog.textContent).toContain('Выбрано: 1 из 3');
  // Группы жанров сворачиваются: первая раскрыта, вторая свёрнута (чипы Hip-Hop нет).
  const groupButtons = [...dialog.querySelectorAll('button[aria-expanded]')];
  expect(groupButtons.length).toBeGreaterThanOrEqual(2);
  expect(groupButtons[0].getAttribute('aria-expanded')).toBe('true');
  expect(groupButtons[1].getAttribute('aria-expanded')).toBe('false');
  expect(dialog.textContent).not.toContain('Hip-Hop');
  click(groupButtons[1]);
  expect(dialog.textContent).toContain('Hip-Hop');
  // Карточки характера: три в ряд на широкой панели через контейнерный запрос.
  const characterGrid = [...dialog.querySelectorAll('div')].find((d) => d.className.includes('@min-[30rem]:grid-cols-3'));
  expect(characterGrid).toBeTruthy();
  // Esc закрывает модалку.
  const target = (document.activeElement ?? dialog) as Element;
  act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
  expect(host.querySelector('[role="dialog"]')).toBeNull();
});

it('блок B: Tab внутри модалки не уходит за её пределы', () => {
  renderWave([]);
  const dialog = openModal();
  const focusables = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled])')];
  const last = focusables[focusables.length - 1];
  act(() => { last.focus(); });
  expect(document.activeElement).toBe(last);
  act(() => {
    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  });
  // Фокус вернулся на первый элемент панели (крестик закрытия).
  expect(document.activeElement).toBe(focusables[0]);
});
