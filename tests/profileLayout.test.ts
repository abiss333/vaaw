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
  created_at: '2019-03-12T00:00:00Z',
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
      onOpenSection: noop,
      ...overrides,
    } as never)
  );
}

describe('профиль блоками — раскладка и состав', () => {
  it('свой профиль: шапка с «Редактировать», без «Подписаться»/«Написать»; пустое «О себе» — подсказка с кнопкой (0.28.9)', () => {
    const empty = makeProfile({ user: { ...baseUser, description: null } });
    const html = render(empty, true);
    expect(html).toContain('Редактировать');
    expect(html).not.toContain('Подписаться');
    expect(html).not.toContain('Написать');
    // у своего профиля пустое био показывает блок «О себе» с подсказкой и кнопкой заполнения;
    // у чужого пустая карточка по-прежнему не рендерится (следующий тест)
    expect(html).toContain('Заполнить');
    expect(html).toContain('>О себе<');
    // редактирование по-прежнему доступно из шапки
    expect(html).toContain('aria-label="Редактировать профиль"');
  });

  it('чужой профиль: «Написать» и «Подписаться» на месте, «Редактировать» скрыта; пустое «О себе» карточку не рендерит', () => {
    const html = render(makeProfile({ user: { ...baseUser, description: null } }), false);
    expect(html).toContain('Написать');
    expect(html).toContain('Подписаться');
    expect(html).not.toContain('Редактировать');
    expect(html).not.toContain('ничего не рассказал о себе');
    expect(html).not.toContain('>О себе<');
  });

  it('имя, галочка проверенного, город и страна видны в шапке', () => {
    const html = render(makeProfile(), false);
    expect(html).toContain('block_test_user');
    expect(html).toContain('Berlin');
    expect(html).toContain('DE');
  });

  it('шесть ячеек статистики, каждая — кнопка с реальным числом, без обмана', () => {
    const html = render(makeProfile(), false);
    for (const label of ['подписчиков', 'подписок', 'треков', 'лайков', 'плейлистов', 'репостов']) {
      expect(html).toContain(label);
    }
    // подписчики из API (1200, не «число загруженного списка=0»): compact + форма many
    expect(html).toContain('aria-label="1,2\u00A0тыс. подписчиков"'); // compact по ru-локали
    expect(html).toContain('aria-label="4,3\u00A0тыс. лайков"');
  });

  it('дата регистрации в шапке видна, если есть в API', () => {
    const html = render(makeProfile(), false);
    expect(html).toContain('На SoundCloud с');
    expect(html).toContain('2019');
  });

  it('дата регистрации не рендерится, если created_at отсутствует/битый', () => {
    const noDate = render(makeProfile({ user: { ...baseUser, created_at: undefined } }), false);
    expect(noDate).not.toContain('На SoundCloud с');
    const badDate = render(makeProfile({ user: { ...baseUser, created_at: 'не-дата' } }), false);
    expect(badDate).not.toContain('На SoundCloud с');
  });

  it('ячейки статистики — полоса 3.5rem / сетка 3×2 (0.28.9), подписи одной строкой без многоточия', () => {
    const html = render(makeProfile(), false);
    expect(html).toContain('profile-stats-seg');
    expect(html).toContain('truncate');
    expect(html).not.toMatch(/…/); // подписи не обрезаются многоточием в разметке источника
    expect(html).not.toMatch(/aria-label="[^"]*…/); // никаких «обрезанных» чисел в подписях
  });

  it('при клиппинге «Топ треки»/«Последние» показывается рабочая «Показать все»', () => {
    const html = render(makeProfile(), false); // 6 треков в фикстуре
    const shows = html.match(/>Показать все</g) || [];
    expect(shows.length).toBeGreaterThanOrEqual(2); // в обеих секциях
  });

  it('не больше пяти строк в «Топ треки»/«Последние»', () => {
    const html = render(makeProfile(), false);
    const inTop = html.slice(html.indexOf('Топ треки'), html.indexOf('Последние'));
    // блок «Последние» — последний в обзоре (полоса вкладок убрана, блок D)
    const inRecent = html.slice(html.indexOf('Последние'));
    expect((inTop.match(/<li/g) || []).length).toBe(5);
    expect((inRecent.match(/<li/g) || []).length).toBe(5);
  });

  it('порядок блоков (блок D): шапка → «О себе» → статистика → «Топ треки»; пилюльной полосы вкладок нет', () => {
    const html = render(makeProfile(), false);
    const aboutIdx = html.indexOf('Пишу рейва в подвале.');
    const statsIdx = html.indexOf('aria-label="1,2\u00A0тыс. подписчиков"');
    const topIdx = html.indexOf('Топ треки');
    expect(aboutIdx).toBeGreaterThan(-1);
    expect(statsIdx).toBeGreaterThan(aboutIdx);
    expect(topIdx).toBeGreaterThan(statsIdx);
    // полосы вкладок Tracks/Playlists/… больше нет
    expect(html).not.toContain('border-b border-white/[0.07]');
    expect(html).not.toContain('role="tablist"');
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
    // статистика: CSS-классы .profile-stats (полоса ≥900px / сетка 3×2) вместо Tailwind-перелома (0.28.9)
    expect(html).toContain('profile-stats');
    expect(html).toContain('class="profile-stats"');
    expect(html).not.toMatch(/[wh]-\[\d+px\]/);
  });
});
