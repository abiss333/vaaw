// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ImmersiveWave } from '../src/renderer/components/ImmersiveWave';
import type { ScTrack } from '../src/shared/types';
const track = { id: 1, title: 'Тестовый трек', user: { id: 1, username: 'Исполнитель' }, duration: 30000, artwork_url: '' } as ScTrack;
let host: HTMLDivElement; let root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
it('renders the hero and preserves wave start, tuning and local exclusion actions', () => {
  const onChangeSettings = vi.fn(), onStartOrToggleWave = vi.fn(), onDislikeWaveTrack = vi.fn();
  act(() => root.render(createElement(ImmersiveWave, {
    accentColor: 'rgb(80, 90, 100)',
    waveSettings: { mood: 'calm', activity: 'any', character: 'balanced', genre: 'all', genres: [], moods: [] },
    waveTracks: [{ track, reason: '', score: 1 }],
    loading: false, loadingMore: false,
    isPlaying: true, isWavePlaying: true, isWaveMode: true,
    likedSet: new Set<number>(), repostedSet: new Set<number>(),
    density: 'comfortable', history: [],
    onChangeSettings, onStartOrToggleWave, onDislikeWaveTrack,
    onRefreshWave: vi.fn(), onLoadMoreWave: vi.fn(), onPlayTrack: vi.fn(),
    onTogglePlayPause: vi.fn(), onToggleLike: vi.fn(), onToggleRepost: vi.fn(),
    onAddToPlaylist: vi.fn(), onAddToQueue: vi.fn(), onOpenArtist: vi.fn(),
  })));
  expect(host.textContent).toContain('Моя волна');
  const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  const cta = [...host.querySelectorAll('button')].find(b => b.textContent?.includes('Пауза') || b.textContent?.includes('Слушать волну') || b.textContent?.includes('Продолжить'))!;
  click(cta); expect(onStartOrToggleWave).toHaveBeenCalledOnce();
  const row = host.querySelector('.track-row-opt')!;
  act(() => { row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); });
  const dislikeMenuItem = [...document.body.querySelectorAll('button')].find(b => b.textContent === 'Не предлагать в моей волне')!;
  click(dislikeMenuItem); expect(onDislikeWaveTrack).toHaveBeenCalledWith(track);
});

it('блок C: футер модалки волны зафиксирован и кнопки кликабельны', () => {
  const onChangeSettings = vi.fn();
  act(() => root.render(createElement(ImmersiveWave, {
    accentColor: 'rgb(80, 90, 100)',
    waveSettings: { mood: 'calm', activity: 'any', character: 'balanced', genre: 'all', genres: [], moods: [] },
    waveTracks: [{ track, reason: '', score: 1 }],
    loading: false, loadingMore: false,
    isPlaying: true, isWavePlaying: true, isWaveMode: true,
    likedSet: new Set<number>(), repostedSet: new Set<number>(),
    density: 'comfortable', history: [],
    onChangeSettings, onStartOrToggleWave: vi.fn(), onDislikeWaveTrack: vi.fn(),
    onRefreshWave: vi.fn(), onLoadMoreWave: vi.fn(), onPlayTrack: vi.fn(),
    onTogglePlayPause: vi.fn(), onToggleLike: vi.fn(), onToggleRepost: vi.fn(),
    onAddToPlaylist: vi.fn(), onAddToQueue: vi.fn(), onOpenArtist: vi.fn(),
  })));
  const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  const tuneButton = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Настроить')!;
  expect(tuneButton).toBeTruthy();
  click(tuneButton);
  const dialog = host.querySelector('[role="dialog"]')!;
  expect(dialog).toBeTruthy();
  const applyButton = [...dialog.querySelectorAll('button')].find(b => b.textContent?.includes('Применить и обновить волну'))!;
  const resetButton = [...dialog.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Сбросить')!;
  expect(applyButton).toBeTruthy();
  expect(resetButton).toBeTruthy();
  // Прокручивается только тело; футер — сосед прокручиваемой области, не внутри неё.
  const scrollBody = [...dialog.querySelectorAll('div')].find(d => d.classList.contains('overflow-y-auto'))!;
  expect(scrollBody).toBeTruthy();
  expect(scrollBody.contains(applyButton)).toBe(false);
  expect(scrollBody.contains(resetButton)).toBe(false);
  const footer = applyButton.closest('div')!;
  expect(footer.className).toContain('shrink-0');
  // Кнопки кликабельны: «Применить» сохраняет настройки и закрывает модалку.
  click(applyButton);
  expect(onChangeSettings).toHaveBeenCalledOnce();
  expect(host.querySelector('[role="dialog"]')).toBeNull();
});
