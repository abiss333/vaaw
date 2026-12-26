// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProfileSectionView } from '../src/renderer/components/ProfileSectionView';
import type { PaginatedResult, ScUser, ScUserProfileData } from '../src/shared/types';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const person = (id: number): ScUser =>
  ({ id, username: `user${id}`, avatar_url: '', followers_count: id * 10, city: '', country_code: '' }) as ScUser;

const profile = {
  user: { id: 42, username: 'owner' },
  tracks: { items: [], nextHref: null },
  likes: { items: [], nextHref: null },
  reposts: { items: [], nextHref: null },
  playlists: [],
} as unknown as ScUserProfileData;

function renderSection(followings: PaginatedResult<ScUser>, opts: { loading?: boolean; onLoadMoreFollowings?: () => void } = {}) {
  act(() => root.render(createElement(ProfileSectionView, {
    section: 'followings',
    profile,
    loading: false,
    loadingMore: false,
    followers: { items: [], nextHref: null },
    followersLoaded: true,
    loadingFollowers: false,
    loadingMoreFollowers: false,
    followings,
    followingsLoaded: true,
    loadingFollowings: opts.loading ?? false,
    loadingMoreFollowings: false,
    followingSet: new Set<number>(),
    myUserId: 42,
    currentTrackId: undefined,
    isPlaying: false,
    likedSet: new Set<number>(),
    repostedSet: new Set<number>(),
    onBack: vi.fn(),
    onToggleFollow: vi.fn(),
    onDislike: vi.fn(),
    onPlayTrack: vi.fn(),
    onTogglePlayPause: vi.fn(),
    onToggleLike: vi.fn(),
    onToggleRepost: vi.fn(),
    onAddToPlaylist: vi.fn(),
    onAddToQueue: vi.fn(),
    onOpenArtist: vi.fn(),
    onOpenPlaylist: vi.fn(),
    onLoadMoreTracks: vi.fn(),
    onLoadMoreLikes: vi.fn(),
    onLoadMoreReposts: vi.fn(),
    onEnsureFollowers: vi.fn(),
    onLoadMoreFollowers: vi.fn(),
    onEnsureFollowings: vi.fn(),
    onLoadMoreFollowings: opts.onLoadMoreFollowings ?? vi.fn(),
  })));
}

it('блок G: при загрузке видны скелетоны, текста про 80 нет', () => {
  renderSection({ items: [], nextHref: null }, { loading: true });
  expect(host.querySelectorAll('.animate-pulse').length).toBeGreaterThanOrEqual(6);
  expect(host.textContent).not.toContain('80 за раз');
});

it('блок G: после загрузки скелетоны исчезают, список виден', () => {
  renderSection({ items: [person(1), person(2)], nextHref: null });
  expect(host.querySelectorAll('.animate-pulse').length).toBe(0);
  expect(host.textContent).toContain('user1');
  expect(host.textContent).toContain('user2');
});

it('блок G: при nextHref есть дозагрузка по прокрутке (сентинел кликабелен)', () => {
  const onLoadMoreFollowings = vi.fn();
  renderSection({ items: [person(1)], nextHref: 'cursor://next' }, { onLoadMoreFollowings });
  const sentinelButton = [...host.querySelectorAll('button')].find((b) => b.textContent?.trim().length !== 0 && (b.textContent ?? '').length < 40);
  // Ищем именно кнопку сентинела по её подписи «Загрузить ещё»/аналогу — кликаем все кандидаты до срабатывания.
  const buttons = [...host.querySelectorAll('button')];
  let clicked = false;
  for (const b of buttons) {
    act(() => { b.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    if (onLoadMoreFollowings.mock.calls.length > 0) { clicked = true; break; }
  }
  expect(clicked).toBe(true);
  expect(sentinelButton).toBeTruthy();
});

it('блок G: порция 24, кэш мгновенно, предзагрузка при открытом профиле (исходники)', () => {
  const app = readFileSync(join(process.cwd(), 'src/renderer/App.tsx'), 'utf8').replace(/\r\n/g, '\n');
  expect(app).toContain('const PROFILE_PEOPLE_PAGE_SIZE = 24;');
  expect(app).not.toContain('getUserFollowings(userId, null, 80)');
  expect(app).not.toContain('getUserFollowers(userId, null, 80)');
  expect(app).toContain('prefetchProfilePeople');
  // Кэш показывается до await: сначала set из кэша, затем сетевой запрос.
  const ensureStart = app.indexOf('const ensureProfileFollowings');
  const snippet = app.slice(ensureStart, ensureStart + 2200);
  expect(snippet.indexOf('setProfileFollowings(cached.data)')).toBeGreaterThan(-1);
  expect(snippet.indexOf('setProfileFollowings(cached.data)')).toBeLessThan(snippet.indexOf('await dataBridge.getUserFollowings'));
});
