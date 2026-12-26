// @vitest-environment jsdom
/**
 * Блок D: отдельная страница раздела профиля — кнопка «Назад» ведёт на обзор,
 * списки переиспользуют TrackList/InfiniteScrollSentinel (пагинация на месте),
 * раздел подписчиков лениво подгружает первую страницу.
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileSectionView } from '../src/renderer/components/ProfileSectionView';
import type { ScTrack, ScUserProfileData } from '../src/shared/types';

const track = (id: number): ScTrack =>
  ({
    id,
    urn: `soundcloud:tracks:${id}`,
    title: `SectionTrack${id}`,
    permalink_url: `https://soundcloud.com/u/track-${id}`,
    artwork_url: null,
    duration: 1000,
    user: { id: 777001, username: 'section_user' },
  } as unknown as ScTrack);

const profile: ScUserProfileData = {
  user: {
    id: 777001,
    urn: 'soundcloud:users:777001',
    username: 'section_user',
    permalink_url: 'https://soundcloud.com/section_user',
    avatar_url: '',
  } as ScUserProfileData['user'],
  tracks: { items: [track(1), track(2)], nextHref: 'https://api.soundcloud.com/users/777001/tracks?offset=2' },
  playlists: [],
  likes: { items: [], nextHref: null },
  reposts: { items: [], nextHref: null },
};

class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  private callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    MockIntersectionObserver.instances.push(this);
  }
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  trigger(isIntersecting: boolean) {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

describe('ProfileSectionView (блок D)', () => {
  let host: HTMLDivElement;
  let root: Root;
  let savedIO: typeof IntersectionObserver | undefined;
  const onBack = vi.fn();
  const onEnsureFollowers = vi.fn();
  const onLoadMoreTracks = vi.fn();

  const renderSection = (section: string, overrides: Record<string, unknown> = {}) => {
    act(() => {
      root.render(
        createElement(ProfileSectionView, {
          section,
          profile,
          loading: false,
          loadingMore: false,
          followers: { items: [], nextHref: null },
          followersLoaded: false,
          loadingFollowers: false,
          loadingMoreFollowers: false,
          followings: { items: [], nextHref: null },
          followingsLoaded: true,
          loadingFollowings: false,
          loadingMoreFollowings: false,
          followingSet: new Set<number>(),
          myUserId: 999999,
          currentTrackId: undefined,
          isPlaying: false,
          likedSet: new Set<number>(),
          repostedSet: new Set<number>(),
          onBack,
          onToggleFollow: vi.fn(),
          onDislike: vi.fn(),
          onPlayTrack: vi.fn(),
          onTogglePlayPause: vi.fn(),
          onToggleLike: vi.fn(),
          onToggleRepost: vi.fn(),
          onAddToPlaylist: vi.fn(),
          onAddToQueue: vi.fn(),
          onOpenArtist: vi.fn(),
          onOpenTrack: vi.fn(),
          onOpenLyrics: vi.fn(),
          onOpenPlaylist: vi.fn(),
          onLoadMoreTracks,
          onLoadMoreLikes: vi.fn(),
          onLoadMoreReposts: vi.fn(),
          onEnsureFollowers,
          onLoadMoreFollowers: vi.fn(),
          onEnsureFollowings: vi.fn(),
          onLoadMoreFollowings: vi.fn(),
          ...overrides,
        } as never)
      );
    });
  };

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    savedIO = globalThis.IntersectionObserver;
    MockIntersectionObserver.instances = [];
    (globalThis as typeof globalThis).IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    onBack.mockClear();
    onEnsureFollowers.mockClear();
    onLoadMoreTracks.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    if (savedIO) (globalThis as typeof globalThis).IntersectionObserver = savedIO;
  });

  it('кнопка «Назад» возвращает на обзор профиля', () => {
    renderSection('tracks');
    const back = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Назад'));
    expect(back).toBeTruthy();
    act(() => {
      back!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('страница треков рендерит строки и пагинация InfiniteScrollSentinel вызывает onLoadMoreTracks', () => {
    renderSection('tracks');
    expect(host.textContent).toContain('SectionTrack1');
    expect(host.textContent).toContain('SectionTrack2');
    // Sentinel создаёт свой IntersectionObserver; триггер пересечения должен позвать загрузку следующей страницы
    const sentinelObserver = MockIntersectionObserver.instances[MockIntersectionObserver.instances.length - 1];
    act(() => {
      sentinelObserver.trigger(true);
    });
    expect(onLoadMoreTracks).toHaveBeenCalledTimes(1);
  });

  it('раздел подписчиков лениво запрашивает первую страницу', () => {
    renderSection('followers');
    expect(onEnsureFollowers).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('Подписчики');
  });

  it('пустой раздел лайков показывает существующее пустое состояние', () => {
    renderSection('likes');
    expect(host.textContent).toContain('Лайкнутых треков пока нет');
  });
});
