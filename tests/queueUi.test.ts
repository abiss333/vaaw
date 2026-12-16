// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueueDrawer } from '../src/renderer/components/QueueDrawer';
import { TrackList } from '../src/renderer/components/TrackList';
import type { ScTrack } from '../src/shared/types';

const track = (id: number): ScTrack => ({ id, title: `Track ${id}`, user: { id: 11, username: 'Artist', avatar_url: '', permalink_url: '', followers_count: 0, followings_count: 0 }, duration: 30000, artwork_url: '', permalink_url: `https://soundcloud.com/test/${id}` } as unknown as ScTrack);
const a = track(1), b = track(2);
let host: HTMLDivElement; let root: Root;
const click = (element: Element) => act(() => { element.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
const buttonByText = (text: string) => [...document.querySelectorAll('button')].find(e => e.textContent?.trim() === text)!;
beforeEach(() => { (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });

describe('queue and track actions', () => {
  it('likes the chosen queue track, opens its menu and excludes that same track', () => {
    const onLike = vi.fn(), onDislike = vi.fn(), onSelectIndex = vi.fn(), onTogglePlay = vi.fn();
    act(() => root.render(createElement(QueueDrawer, { open: true, queue: [a,b], currentIndex: 0, accentColor: '#ff5500', isPlaying: true, likedSet: new Set([1]), repostedSet: new Set<number>(), onLike, onDislike, onSelectIndex, onTogglePlay, onRemoveIndex: vi.fn(), onMove: vi.fn(), onPlayNext: vi.fn(), onClearUpcoming: vi.fn(), onClose: vi.fn(), onRepost: vi.fn(), onPlaylist: vi.fn(), onArtist: vi.fn(), onLyrics: vi.fn() })));
    const hearts = document.querySelectorAll('[aria-label="Лайкнуть трек"]');
    click(hearts[0]); expect(onLike).toHaveBeenCalledWith(b); expect(onSelectIndex).not.toHaveBeenCalled();
    click(document.querySelector('[aria-label="Не предлагать в моей волне: Track 2"]')!); expect(onDislike).toHaveBeenCalledWith(b);
    click(document.querySelector('[aria-label="Действия: Track 2"]')!);
    expect(document.querySelector('[aria-label="Действия: Track 2"][role="group"]')).not.toBeNull();
    click(buttonByText('Не предлагать в моей волне')); expect(onDislike).toHaveBeenCalledWith(b);
    expect(document.querySelector('[role="group"]')).toBeNull();
    click(document.querySelector('[aria-label="Пауза: Track 1"]')!); expect(onTogglePlay).toHaveBeenCalledOnce();
  });
  it('supports queue drag reorder while preserving drop position', () => {
    const onMove = vi.fn();
    act(() => root.render(createElement(QueueDrawer, { open: true, queue: [a,b], currentIndex: 0, accentColor: '#ff5500', isPlaying: true, likedSet: new Set<number>(), repostedSet: new Set<number>(), onLike: vi.fn(), onDislike: vi.fn(), onSelectIndex: vi.fn(), onTogglePlay: vi.fn(), onRemoveIndex: vi.fn(), onMove, onPlayNext: vi.fn(), onClearUpcoming: vi.fn(), onClose: vi.fn(), onRepost: vi.fn(), onPlaylist: vi.fn(), onArtist: vi.fn(), onLyrics: vi.fn() })));
    const rows = [...host.querySelectorAll('[draggable="true"]')];
    const data = new Map<string,string>();
    const transfer = { effectAllowed: '', dropEffect: '', setData: (key: string, val: string) => data.set(key,val), getData: (key: string) => data.get(key) ?? '', get types() { return [...data.keys()]; } };
    const drag = (type: string, row: Element) => { const event = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: transfer }); act(() => row.dispatchEvent(event)); };
    drag('dragstart', rows[1]); drag('dragover', rows[0]); drag('drop', rows[0]);
    expect(onMove).toHaveBeenCalledWith(1, 0);
  });
  it('offers play next through the same menu in normal track lists without starting playback', () => {
    const add = vi.fn(), play = vi.fn();
    act(() => root.render(createElement(TrackList, { rows: [{ track: a }], isPlaying: false, likedSet: new Set<number>(), onPlayTrack: play, onTogglePlayPause: vi.fn(), onToggleLike: vi.fn(), onAddToQueue: add, onDislike: vi.fn() })));
    click(document.querySelector('[aria-label="Действия: Track 1"]')!);
    click(buttonByText('Воспроизвести следующим'));
    expect(add).toHaveBeenCalledWith(a, 'next'); expect(play).not.toHaveBeenCalled();
  });
});

describe('new queue surface', () => {
  it('separates current and upcoming tracks while preserving actions and rollback', () => {
    const onLike = vi.fn(), onDislike = vi.fn(), onToggleDesign = vi.fn(), onClearUpcoming = vi.fn();
    act(() => root.render(createElement(QueueDrawer, { modern: true, onToggleDesign, open: true, queue: [a,b], currentIndex: 0, accentColor: '#5599ff', isPlaying: true, likedSet: new Set<number>(), repostedSet: new Set<number>(), onLike, onDislike, onSelectIndex: vi.fn(), onTogglePlay: vi.fn(), onRemoveIndex: vi.fn(), onMove: vi.fn(), onPlayNext: vi.fn(), onClearUpcoming, onClose: vi.fn(), onRepost: vi.fn(), onPlaylist: vi.fn(), onArtist: vi.fn(), onLyrics: vi.fn() })));
    expect(host.querySelector('.studio-current-card')?.textContent).toContain('Track 1');
    expect(host.querySelector('.studio-queue-rows')?.textContent).toContain('Track 2');
    click(host.querySelector('[aria-label="Не предлагать в моей волне: Track 1"]')!); expect(onDislike).toHaveBeenCalledWith(a);
    click(host.querySelector('[aria-label="Лайкнуть трек"]')!); expect(onLike).toHaveBeenCalledWith(a);
    click(host.querySelector('[aria-label="Действия: Track 2"]')!); click(buttonByText('Не предлагать в моей волне')); expect(onDislike).toHaveBeenCalledWith(b);
    click(buttonByText('Очистить')); expect(onClearUpcoming).toHaveBeenCalledOnce();
    click(host.querySelector('[aria-label="Перейти на классический интерфейс приложения"]')!); expect(onToggleDesign).toHaveBeenCalledOnce();
  });
  it('accepts a drop on the current track', () => {
    const onMove = vi.fn();
    act(() => root.render(createElement(QueueDrawer, { modern: true, open: true, queue: [a,b], currentIndex: 0, accentColor: '#ff5500', isPlaying: true, likedSet: new Set<number>(), repostedSet: new Set<number>(), onLike: vi.fn(), onDislike: vi.fn(), onSelectIndex: vi.fn(), onTogglePlay: vi.fn(), onRemoveIndex: vi.fn(), onMove, onPlayNext: vi.fn(), onClearUpcoming: vi.fn(), onClose: vi.fn(), onRepost: vi.fn(), onPlaylist: vi.fn(), onArtist: vi.fn(), onLyrics: vi.fn() })));
    const rows = [...host.querySelectorAll('[draggable="true"]')]; const data = new Map<string,string>();
    const transfer = { effectAllowed: '', dropEffect: '', setData: (key: string, val: string) => data.set(key,val), getData: (key: string) => data.get(key) ?? '', get types() { return [...data.keys()]; } };
    for (const [type, row] of [['dragstart', rows[1]], ['dragover', rows[0]], ['drop', rows[0]]] as const) { const event = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: transfer }); act(() => row.dispatchEvent(event)); }
    expect(onMove).toHaveBeenCalledWith(1, 0);
  });
});
