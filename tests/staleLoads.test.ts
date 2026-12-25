/**
 * Регрессии Этапа 2 (пункты 6–10): устаревшие ответы не затирают текущий экран,
 * фоновое обновление не сбрасывает пролистанные списки, у экранов свои флаги загрузки.
 *
 * Поведенческая часть — чистые помощники из src/renderer/utils/refreshMerge.ts.
 * Проводка в App.tsx закреплена контрактным тестом по исходнику приложения.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  mergeFirstPage,
  appendUniqueItems,
  keepPagedCursor,
  appendProfileSection,
} from '../src/renderer/utils/refreshMerge';
import type { ScTrack, ScUserProfileData, ScUser } from '../src/shared/types';

const track = (id: number): ScTrack =>
  ({
    id,
    urn: `soundcloud:tracks:${id}`,
    title: `Track ${id}`,
    permalink_url: `https://soundcloud.com/a/${id}`,
    artwork_url: null,
    duration: 180000,
    policy: 'ALLOW',
    user: { id: 1000 + id, username: `Artist ${id}` },
    media: { transcodings: [] },
  }) as ScTrack;

const profile = (userId: number, trackIds: number[], nextHref: string | null = 't-page-2'): ScUserProfileData => ({
  user: { id: userId, username: `u${userId}` } as unknown as ScUser,
  tracks: { items: trackIds.map(track), nextHref },
  playlists: [],
  likes: { items: [], nextHref: 'l-page-2' },
  reposts: { items: [], nextHref: 'r-page-2' },
});

describe('mergeFirstPage (возврат в окно / минутный таймер)', () => {
  it('новые элементы первой страницы идут сверху, пролистанные сохраняются', () => {
    const merged = mergeFirstPage([3, 2, 1], [5, 4], (n) => n);
    expect(merged).toEqual([5, 4, 3, 2, 1]);
  });

  it('дедуплицирует по ключу, свежий вариант побеждает', () => {
    const merged = mergeFirstPage([{ id: 1, v: 'old' }], [{ id: 1, v: 'new' }], (i) => i.id);
    expect(merged).toEqual([{ id: 1, v: 'new' }]);
  });

  it('пустая свежая страница возвращает прежний массив (identity)', () => {
    const prev = [1, 2, 3];
    expect(mergeFirstPage(prev, [], (n) => n)).toBe(prev);
  });
});

describe('appendUniqueItems (load more)', () => {
  it('добавляет только отсутствующие в конце', () => {
    expect(appendUniqueItems([1, 2], [2, 3, 4], (n) => n)).toEqual([1, 2, 3, 4]);
  });

  it('возвращает прежний массив, когда добавлять нечего', () => {
    const prev = [1, 2];
    expect(appendUniqueItems(prev, [1, 2], (n) => n)).toBe(prev);
  });
});

describe('keepPagedCursor', () => {
  it('пролистанный курсор не откатывается на первую страницу', () => {
    expect(keepPagedCursor('page-7', 'page-2')).toBe('page-7');
  });

  it('без пролистания курсор первой страницы применяется', () => {
    expect(keepPagedCursor(null, 'page-2')).toBe('page-2');
  });
});

describe('appendProfileSection (догрузка секций профиля)', () => {
  it('ответ чужого профиля отброшен: переключение не затирается устаревшим ответом', () => {
    const prev = profile(42, [1, 2]);
    const next = appendProfileSection(prev, 7, 'tracks', { items: [track(100)], nextHref: null }, (t) => t.id);
    expect(next).toBe(prev);
    expect(next?.tracks.items.map((t) => t.id)).toEqual([1, 2]);
  });

  it('своя секция догружается с дедупликацией и новым курсором', () => {
    const prev = profile(42, [1, 2]);
    const next = appendProfileSection(prev, 42, 'tracks', { items: [track(2), track(3)], nextHref: 'page-3' }, (t) => t.id);
    expect(next?.tracks.items.map((t) => t.id)).toEqual([1, 2, 3]);
    expect(next?.tracks.nextHref).toBe('page-3');
  });

  it('null профиль остаётся null', () => {
    expect(appendProfileSection(null, 42, 'tracks', { items: [track(1)], nextHref: null }, (t) => t.id)).toBeNull();
  });
});

const appSource = () =>
  fs.readFileSync(path.join(__dirname, '../src/renderer/App.tsx'), 'utf8');

describe('App.tsx — контракты Этапа 2', () => {
  it('устаревшие ответы не применяются в loadProfile / runSearch / loadRecommendations (seq-guard)', () => {
    const src = appSource();
    expect(src).toMatch(/const token = \+\+profileReqSeq\.current;/);
    expect(src).toMatch(/token !== profileReqSeq\.current/);
    expect(src).toMatch(/const token = \+\+searchReqSeq\.current;/);
    expect(src).toMatch(/token !== searchReqSeq\.current/);
    expect(src).toMatch(/const token = \+\+recoReqSeq\.current;/);
    expect(src).toMatch(/token !== recoReqSeq\.current/);
    expect(src).toMatch(/const token = \+\+followersReqSeq\.current;/);
    expect(src).toMatch(/const token = \+\+followingsReqSeq\.current;/);
  });

  it('смена цели профиля гасит запросы подписчиков и подписок', () => {
    const src = appSource();
    expect(src).toMatch(/followersReqSeq\.current \+= 1;/);
    expect(src).toMatch(/followingsReqSeq\.current \+= 1;/);
  });

  it('открытие диалога очищает сообщения и курсор до загрузки новых', () => {
    const src = appSource();
    const idx = src.indexOf('openConversationThread = useCallback');
    expect(idx).toBeGreaterThan(-1);
    const body = src.slice(idx, idx + 2400);
    const clearMessages = body.indexOf('setConversationMessages([])');
    const clearCursor = body.indexOf('setMessagesCursor(null)');
    const fetchAt = body.indexOf('getConversationMessages');
    expect(clearMessages).toBeGreaterThan(-1);
    expect(clearCursor).toBeGreaterThan(-1);
    expect(clearMessages).toBeLessThan(fetchAt);
    expect(clearCursor).toBeLessThan(fetchAt);
  });

  it('неудачное обновление страницы трека сохраняет показанный трек с тем же id', () => {
    const src = appSource();
    const idx = src.indexOf("activeNav.type !== 'track'");
    expect(idx).toBeGreaterThan(-1);
    const body = src.slice(idx, idx + 1400);
    expect(body).toContain('prev.id === id ? prev : null');
    expect(body).not.toContain('setTrackPageData(null);');
  });

  it('экраны не используют общий loadingView: профиль — profileLoading, уведомления — notificationsLoading, поиск — searchLoading, рекомендации — recoLoading', () => {
    const src = appSource();
    expect(src).not.toContain('loading={loadingView}');
    expect(src).not.toContain('notificationsLoading || loadingView');
    expect(src).not.toContain("loadingView ? t('library.searchInProgress')");
    expect(src).not.toContain("loadingView ? t('library.recommendationsLoading')");
    expect(src).toContain('const [profileLoading, setProfileLoading] = useState(false);');
    expect(src).toContain('const [searchLoading, setSearchLoading] = useState(false);');
    expect(src).toContain('const [recoLoading, setRecoLoading] = useState(false);');
  });

  it('фоновое обновление фида/лайков/истории/уведомлений не откатывает курсор', () => {
    const src = appSource();
    expect(src).toContain('setFeedItems((prev) => mergeFirstPage(prev, result.items, (item) => item.uuid));');
    expect(src).toContain('setFeedCursor((prev) => keepPagedCursor(prev, result.nextHref));');
    expect(src).toContain('setLikesCursor((prev) => keepPagedCursor(prev, result.nextHref));');
    expect(src).toContain('setHistoryCursor((prev) => keepPagedCursor(prev, result.nextHref));');
    expect(src).toContain("mergeFirstPage(prev, res.items, (item) => item.id)");
  });

  it('догрузка секций профиля защищается appendProfileSection', () => {
    const src = appSource();
    expect(src).toContain("appendProfileSection(prev, requestedUserId, 'tracks', res");
    expect(src).toContain("appendProfileSection(prev, requestedUserId, 'likes', res");
    expect(src).toContain("appendProfileSection(prev, requestedUserId, 'reposts', res");
  });
});
