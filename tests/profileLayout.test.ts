/**
 * Профиль блоками: шапка, ячейки статистики, «О себе», «Топ треки»/«Последние».
 * Проверяет раскладку и состав блоков (по образцу tests/largePlayerLayout.test.ts).
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProfileView } from '../src/renderer/components/ProfileView';
import type { ScTrack, ScUser, ScUserProfileData } from '../src/shared/types';

const noop = () => undefined;

const baseUser: ScUser = {
  id: 777001,
  urn: 'soundcloud:users:777001',
  username: 'block_test_user',
  permalink_url: 'https://soundcloud.com/block_test_user',
  avatar_url: '',
  city: 'Berlin',
  country_code: 'DE',
  verified: true,
  followers_count: 1200,
  followings_count: 340,
  likes_count: 4321,
  playlist_count: 17,
  reposts_count: 56,
  track_count: 8,
  description: 'Пишу рейва в подвале.',
};

const mkTrack = (id: number, plays: number, displayDate?: string): ScTrack =>
  ({
    id,
    urn: `soundcloud:tracks:${id}`,
    title: `BlockTestTrack${id}`,
    permalink_url: `https://soundcloud.com/block_test_user/track-${id}`,
    artwork_url: null,
    duration: 123000,
    playback_count: plays,
    creation_date: undefined,
    created_at: displayDate ? undefined : '2024-01-01T00:00:00Z',
    display_date: displayDate,
    user: { id: baseUser.id, username: baseUser.username, verified: true },
  } as unknown as ScTrack);

function makeProfile(overrides: Partial<ScUserProfileData> = {}): ScUserProfileData {
  return {
    user: { ...baseUser },
    tracks: {
      items: [
        mkTrack(1, 10, '2024-03-01T00:00:00Z'),
        mkTrack(2, 900, '2025-11-01T00:00:00Z'),
        mkTrack(3, 50, '2025-02-01T00:00:00Z'),
        mkTrack(4, 700, '2026-01-01T00:00:00Z'),
        mkTrack(5, 100, '2024-08-01T00:00:00Z'),
        mkTrack(6, 600, '2025-07-01T00:00:00Z'),
      ],
      nextHref: null,
    },
    playlists: Array.from({ length: 17 }, (_, i) => ({ id: i + 1 })) as never[],
    likes: { items: [], nextHref: null },
    reposts: { items: [], nextHref: null },
    ...overrides,
  };
}

function render(profile: ScUserProfileData | null, own: boolean, overrides: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    React.createElement(ProfileView, {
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
      myUserId: own ? profile?.user.id : 999999,
      isOwnProfile: own,
      isFollowing: false,
      followBusy: false,
      currentTrackId: undefined,
      isPlaying: false,
      likedSet: new Set<number>(),
      repostedSet: new Set<number>(),
      onToggleFollow: noop,
      onDislike: noop,
      onOpenAuthModal: noop,
      onEditProfile: noop,
      onCreatePlaylist: noop,
      onPlayTrack: noop,
      onTogglePlayPause: noop,
      onToggleLike: noop,
      onToggleRepost: noop,
      onAddToPlaylist: noop,
      onAddToQueue: noop,
      onOpenArtist: noop,
      onOpenLyrics: noop,
      onMessageUser: noop,
      onOpenPlaylist: noop,
      onLoadMoreTracks: noop,
      onLoadMoreLikes: noop,
      onLoadMoreReposts: noop,
      onEnsureFollowers: noop,
      onLoadMoreFollowers: noop,
      onEnsureFollowings: noop,
      onLoadMoreFollowings: noop,
      onOpenTrack: noop,
      ...overrides,
    } as never)
  );
}

describe('профиль блоками — раскладка и состав', () => {
  it('свой профиль: шапка с «Редактировать», без «Подписаться»/«Написать», CTA заполнения «О себе»', () => {
    const empty = makeProfile({ user: { ...baseUser, description: null } });
    const html = render(empty, true);
    expect(html).toContain('Редактировать');
    expect(html).not.toContain('Подписаться');
    expect(html).not.toContain('Написать');
    expect(html).toContain('Заполнить');
    // пустое состояние блока «О себе» ведёт в рабочий редактор (onClick — onEditProfile)
    expect(html).toContain('aria-label="Редактировать профиль"');
  });

  it('чужой профиль: «Написать» и «Подписаться» на месте, «Редактировать» скрыта; «О себе» без description — текстовая заглушка', () => {
    const html = render(makeProfile({ user: { ...baseUser, description: null } }), false);
    expect(html).toContain('Написать');
    expect(html).toContain('Подписаться');
    expect(html).not.toContain('Редактировать');
    expect(html).toContain('ничего не рассказал о себе');
  });

  it('имя, галочка проверенного, город и страна видны в шапке', () => {
    const html = render(makeProfile(), false);
    expect(html).toContain('block_test_user');
    expect(html).toContain('Berlin');
    expect(html).toContain('DE');
  });

  it('шесть ячеек статистики, каждая — кнопка с реальным числом, без обмана', () => {
    const html = render(makeProfile(), false);
    for (const label of ['Подписчики', 'Подписки', 'Треки', 'Лайки', 'Плейлисты', 'Репосты']) {
      expect(html).toMatch(new RegExp(`aria-label="${label}:`));
    }
    // подписчики из API (1200, не «число загруженного списка=0»)
    expect(html).toContain('aria-label="Подписчики: 1,2'); // compact по ru-локали
  });

  it('«Топ треки»: сортировка по прослушиваниям и без шестого', () => {
    const html = render(makeProfile(), false);
    const start = html.indexOf('Топ');
    const end = html.indexOf('Последние');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const section = html.slice(start, end);
    expect(section.indexOf('BlockTestTrack2')).toBeLessThan(section.indexOf('BlockTestTrack4'));
    expect(section.indexOf('BlockTestTrack4')).toBeLessThan(section.indexOf('BlockTestTrack6'));
    expect(section).not.toContain('BlockTestTrack1'); // 10 plays — последний из шести, не попадает в топ-5
  });

  it('«Последние»: свежие релизы первыми по display_date', () => {
    const html = render(makeProfile(), false);
    const start = html.indexOf('Последние');
    expect(start).toBeGreaterThan(-1);
    const section = html.slice(start); // недавние рендерятся раньше вкладок — первое вхождение и есть блок «Последние»
    expect(section.indexOf('BlockTestTrack4')).toBeLessThan(section.indexOf('BlockTestTrack2'));
  });

  it('пустое «Топ треки» показывает понятное пустое состояние', () => {
    const html = render(
      makeProfile({ tracks: { items: [], nextHref: null } }),
      false
    );
    expect(html).toContain('Треков пока нет');
  });

  it('контейнерные запросы вместо оконной ширины; никаких px-хардкодов в размерах', () => {
    const html = render(makeProfile(), false);
    expect(html).toContain('@container');
    expect(html).toContain('@[980px]:grid-cols-2');
    expect(html).toContain('@[1200px]:grid-cols-6');
    expect(html).not.toMatch(/[wh]-\[\d+px\]/);
  });
});
