/**
 * Блок C: сайдбар делит медиатеку на «Альбомы» и «Плейлисты» по is_album.
 * Пустой раздел скрыт полностью; «+» создания — только у плейлистов.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sidebar } from '../src/renderer/components/Sidebar';
import type { ScPlaylist } from '../src/shared/types';

const noop = () => undefined;

const mkPlaylist = (id: number, title: string, isAlbum?: boolean): ScPlaylist =>
  ({
    id,
    title,
    is_album: isAlbum,
    artwork_url: '',
    track_count: 3,
    user: { id: 42, username: 'me' },
  } as unknown as ScPlaylist);

function renderSidebar(playlists: ScPlaylist[]) {
  return renderToStaticMarkup(
    React.createElement(Sidebar, {
      activeNav: { type: 'wave' },
      onSelectNav: noop,
      likesCount: 0,
      unreadNotificationsCount: 0,
      myUserId: 42,
      playlists,
      onCreatePlaylist: noop,
      onOpenCustomization: noop,
      onEnterMiniPlayer: noop,
      isElectron: false,
      compact: false,
      floating: false,
      floatingOpen: false,
      onCloseFloating: noop,
      accentColor: '#ff5500',
    } as never)
  );
}

describe('Sidebar — разделы «Альбомы»/«Плейлисты» (блок C)', () => {
  it('альбомы и плейлисты разделены по is_album, альбомы — первым разделом', () => {
    const html = renderSidebar([
      mkPlaylist(1, 'Мой плейлист'),
      mkPlaylist(2, 'Мой альбом', true),
      mkPlaylist(3, 'Второй плейлист'),
    ]);
    const albumsIdx = html.indexOf('Альбомы');
    const playlistsIdx = html.lastIndexOf('Плейлисты');
    expect(albumsIdx).toBeGreaterThan(-1);
    expect(playlistsIdx).toBeGreaterThan(albumsIdx);
    // заголовок альбома внутри раздела альбомов (до заголовка плейлистов)
    const albumTile = html.indexOf('Мой альбом');
    const playlistTile = html.indexOf('Мой плейлист');
    expect(albumTile).toBeGreaterThan(albumsIdx);
    expect(albumTile).toBeLessThan(playlistsIdx);
    expect(playlistTile).toBeGreaterThan(playlistsIdx);
  });

  it('пустой раздел альбомов не рендерится', () => {
    const html = renderSidebar([mkPlaylist(1, 'Только плейлист')]);
    expect(html).not.toContain('>Альбомы<');
    expect(html).toContain('Только плейлист');
  });

  it('пустой раздел плейлистов скрыт, альбомы остаются', () => {
    const html = renderSidebar([mkPlaylist(2, 'Только альбом', true)]);
    expect(html).toContain('>Альбомы<');
    expect(html).toContain('Только альбом');
    // «Плейлисты» как заголовок раздела внутри свёртки не показываем повторно: проверяем отсутствие кнопки создания
    expect(html).not.toContain('aria-label="Создать плейлист"');
  });

  it('полностью пустая медиатека показывает одно пустое состояние', () => {
    const html = renderSidebar([]);
    expect(html).toContain('Здесь появятся ваши плейлисты');
    expect(html).not.toContain('>Альбомы<');
  });
});
