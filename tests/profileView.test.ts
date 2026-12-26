// @vitest-environment jsdom
/**
 * Профиль блоками — интерактив: ячейки статистики открывают страницы разделов
 * (onOpenSection), мини-строки «Топ треков» играют трек / открывают страницу трека.
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileView } from '../src/renderer/components/ProfileView';
import type { ScTrack, ScUser, ScUserProfileData } from '../src/shared/types';

const baseUser: ScUser = {
  id: 777001,
  urn: 'soundcloud:users:777001',
  username: 'block_test_user',
  permalink_url: 'https://soundcloud.com/block_test_user',
  avatar_url: '',
  city: 'Berlin',
  country_code: 'DE',
  followers_count: 1200,
  followings_count: 340,
  likes_count: 4321,
  playlist_count: 3,
  reposts_count: 56,
  track_count: 2,
};

const mkTrack = (id: number, plays: number, displayDate: string): ScTrack =>
  ({
    id,
    urn: `soundcloud:tracks:${id}`,
    title: `BlockTestTrack${id}`,
    permalink_url: `https://soundcloud.com/block_test_user/track-${id}`,
    artwork_url: null,
    duration: 123000,
    playback_count: plays,
    display_date: displayDate,
    user: { id: baseUser.id, username: baseUser.username },
  } as unknown as ScTrack);

const profile: ScUserProfileData = {
  user: baseUser,
  tracks: {
    items: [
      mkTrack(101, 900, '2025-11-01T00:00:00Z'),
      mkTrack(102, 100, '2026-01-15T00:00:00Z'),
    ],
    nextHref: null,
  },
  playlists: [],
  likes: { items: [], nextHref: null },
  reposts: { items: [], nextHref: null },
};

describe('ProfileView — интерактив блоков', () => {
  let host: HTMLDivElement;
  let root: Root;
  const onOpenTrack = vi.fn();
  const onPlayTrack = vi.fn();
  const onOpenSection = vi.fn();

  const renderView = (overrides: Record<string, unknown> = {}) => {
    act(() => {
      root.render(
        createElement(ProfileView, {
          profile,
          loading: false,
          loadingMore: false,
          followers: { items: [], nextHref: null },
          followersLoaded: true,
          loadingFollowers: false,
          loadingMoreFollowers: false,
          followings: { items: [], nextHref: null },
          followingsLoaded: true,
          loadingFollowings: false,
          loadingMoreFollowings: false,
          followingSet: new Set<number>(),
          myUserId: 999999,
          isOwnProfile: false,
          isFollowing: false,
          currentTrackId: undefined,
          isPlaying: false,
          likedSet: new Set<number>(),
          repostedSet: new Set<number>(),
          onToggleFollow: vi.fn(),
          onDislike: vi.fn(),
          onOpenAuthModal: vi.fn(),
          onEditProfile: vi.fn(),
          onCreatePlaylist: vi.fn(),
          onPlayTrack,
          onTogglePlayPause: vi.fn(),
          onToggleLike: vi.fn(),
          onToggleRepost: vi.fn(),
          onAddToPlaylist: vi.fn(),
          onAddToQueue: vi.fn(),
          onOpenArtist: vi.fn(),
          onMessageUser: vi.fn(),
          onOpenPlaylist: vi.fn(),
          onLoadMoreTracks: vi.fn(),
          onLoadMoreLikes: vi.fn(),
          onLoadMoreReposts: vi.fn(),
          onEnsureFollowers: vi.fn(),
          onLoadMoreFollowers: vi.fn(),
          onEnsureFollowings: vi.fn(),
          onLoadMoreFollowings: vi.fn(),
          onOpenTrack,
          onOpenSection,
          ...overrides,
        } as never)
      );
    });
  };

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    onOpenTrack.mockClear();
    onPlayTrack.mockClear();
    onOpenSection.mockClear();
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('клик по ячейке «Лайки» открывает отдельную страницу раздела лайков (блок D)', () => {
    renderView();
    const cell = host.querySelector('button[aria-label*="лайков"]') as HTMLButtonElement;
    expect(cell).toBeTruthy();
    act(() => {
      cell.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onOpenSection).toHaveBeenCalledTimes(1);
    expect(onOpenSection).toHaveBeenCalledWith('likes');
    // обзор не содержит списков разделов — пустое состояние лайков живёт на странице раздела
    expect(host.querySelectorAll('button[role="tab"]')).toHaveLength(0);
  });

  it('клик по названию в «Топ треках» открывает страницу трека', () => {
    renderView();
    const titleButtons = [...host.querySelectorAll('li button')].filter((b) =>
      b.textContent?.startsWith('BlockTestTrack')
    );
    expect(titleButtons.length).toBeGreaterThan(0);
    act(() => {
      titleButtons[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onOpenTrack).toHaveBeenCalledTimes(1);
    expect(onOpenTrack.mock.calls[0][0].title).toMatch(/^BlockTestTrack\d+$/);
  });

  it('клик по обложке в «Топ треках» запускает воспроизведение', () => {
    renderView();
    const playButtons = [...host.querySelectorAll('li button')].filter((b) =>
      (b.getAttribute('aria-label') ?? '').startsWith('Слушать:')
    );
    expect(playButtons.length).toBeGreaterThan(0);
    act(() => {
      playButtons[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onPlayTrack).toHaveBeenCalledTimes(1);
  });
});
