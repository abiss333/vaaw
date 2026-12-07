// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MyWaveView } from '../src/renderer/components/MyWaveView';
import type { ScTrack } from '../src/shared/types';
const track = { id: 1, title: 'Тестовый трек', user: { id: 1, username: 'Исполнитель' }, duration: 30000, artwork_url: '' } as ScTrack;
let host: HTMLDivElement; let root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
it('uses actual wave settings and preserves tuning, playback and local exclusion actions', () => {
  const onChangeSettings = vi.fn(), onStartOrToggleWave = vi.fn(), onDislikeWaveTrack = vi.fn();
  act(() => root.render(createElement(MyWaveView, { modern: true, waveSettings: { mood: 'calm', activity: 'any', character: 'balanced', genre: 'all' }, waveTracks: [{track, reason:'', score:1}], loading:false, loadingMore:false, isWavePlaying:true, isWaveMode:true, currentTrack:track, isPlaying:true, likedSet:new Set<number>(), repostedSet:new Set<number>(), density:'comfortable', accentColor:'rgb(80, 90, 100)', onChangeSettings, onStartOrToggleWave, onDislikeWaveTrack, onRefreshWave:vi.fn(), onLoadMoreWave:vi.fn(), onNextWaveTrack:vi.fn(), onPlayTrack:vi.fn(), onTogglePlayPause:vi.fn(), onToggleLike:vi.fn(), onToggleRepost:vi.fn(), onAddToPlaylist:vi.fn(), onAddToQueue:vi.fn(), onOpenArtist:vi.fn() })));
  expect(host.querySelector('.wave-chips')?.textContent).toContain('Спокойное');
  const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles:true })); });
  click(host.querySelector('.studio-primary')!); expect(onStartOrToggleWave).toHaveBeenCalledOnce();
  // Dislike now lives in the per-row context menu (hero keeps only play/pause and tuning).
  expect(host.querySelector('.studio-primary-next')).toBeNull();
  expect(host.querySelector('.wave-studio-buttons [aria-label="Не предлагать текущий трек в моей волне"]')).toBeNull();
  const row = host.querySelector('.track-row-opt')!;
  act(() => { row.dispatchEvent(new MouseEvent('contextmenu', { bubbles:true })); });
  const dislikeMenuItem = [...document.body.querySelectorAll('button')].find(b => b.textContent === 'Не предлагать в моей волне')!;
  click(dislikeMenuItem); expect(onDislikeWaveTrack).toHaveBeenCalledWith(track);
  // Mood renders as a clickable hashtag; opening it lists the mood options.
  const moodChip = [...host.querySelectorAll('.wave-chip')].find(button => button.textContent?.includes('Настроение'))!;
  click(moodChip);
  const option = [...host.querySelectorAll('.wave-chip-option')].find(button => button.textContent === 'Бодрое')!;
  click(option);
  expect(onChangeSettings).toHaveBeenCalledWith({ mood:'energetic', activity:'any', character:'balanced', genre:'all' });
  // A non-default filter exposes a remove button that resets only that filter.
  const moodChip2 = [...host.querySelectorAll('.wave-chip')].find(button => button.textContent?.includes('Настроение'))!;
  const clear = moodChip2.parentElement?.querySelector('.wave-chip-clear');
  expect(clear).toBeTruthy();
  click(clear as Element);
  expect(onChangeSettings).toHaveBeenLastCalledWith({ mood:'any', activity:'any', character:'balanced', genre:'all' });
});
