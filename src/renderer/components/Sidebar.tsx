import { allowTrackDrop, readTrackDrop } from '../utils/trackDrag';
import React, { memo, useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  Bell,
  Clock,
  Compass,
  Heart,
  ListMusic,
  LogOut,
  MoreHorizontal,
  Palette,
  PictureInPicture2,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import type { ScPlaylist, ScTrack } from '../../shared/types';
import { getHighResArtwork, formatCompactNumber } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { useT } from '../i18n';

export type NavSection =
  | { type: 'wave' }
  | { type: 'feed' }
  | { type: 'discover' }
  | { type: 'likes' }
  | { type: 'history' }
  | { type: 'messages' }
  | { type: 'notifications' }
  | { type: 'search' }
  | { type: 'profile'; userId: number }
  | {
      type: 'profileSection';
      userId: number;
      section: 'tracks' | 'playlists' | 'likes' | 'reposts' | 'followers' | 'followings';
    }
  | { type: 'settings' }
  | { type: 'playlist'; playlistKey: string | number }
  | { type: 'track'; trackId: number };

interface SidebarProps {
  onDropTrack?: (track: ScTrack, playlistId?: number) => void;
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  isWavePlaying?: boolean;
  likesCount: number;
  /** Непрочитанные уведомления (для инструментов в шапке библиотеки). */
  unreadNotificationsCount: number;
  myUserId?: number | null;
  playlists: ScPlaylist[];
  onCreatePlaylist: () => void;
  onOpenCustomization: () => void;
  onEnterMiniPlayer: () => void;
  onQuitApp?: () => void;
  isElectron: boolean;
  /** Режим панели: компактная (только иконки). Циклируется одной кнопкой в заголовке окна. */
  compact: boolean;
  floating: boolean;
  floatingOpen: boolean;
  onCloseFloating: () => void;
  accentColor: string;
}

/** Плашка иконки пункта меню (как в экране настроек): у активного — акцентная заливка. */
const NavIconTile: React.FC<{ active: boolean; accentColor: string; children: React.ReactNode }> = ({
  active,
  accentColor,
  children,
}) => (
  <span
    className={`w-[1.75rem] h-[1.75rem] rounded-lg flex items-center justify-center shrink-0 ${
      active ? '' : 'bg-white/[0.05] text-[color:var(--text-muted)]'
    }`}
    style={active ? { backgroundColor: accentColor, color: 'var(--on-accent)' } : undefined}
  >
    {children}
  </span>
);

export const Sidebar: React.FC<SidebarProps> = memo(
  ({
    onDropTrack,
    activeNav,
    onSelectNav,
    isWavePlaying = false,
    likesCount,
    unreadNotificationsCount,
    myUserId,
    playlists,
    onCreatePlaylist,
      onOpenCustomization,
      onEnterMiniPlayer,
    onQuitApp,
    isElectron,
    compact,
    floating,
    floatingOpen,
    onCloseFloating,
    accentColor,
  }) => {
    const t = useT();
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!menuOpen && !floatingOpen) return;
      const handleOutside = (e: MouseEvent) => {
        if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) {
          setMenuOpen(false);
        }
      };
      const handleKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setMenuOpen(false);
          if (floating && floatingOpen) onCloseFloating();
        }
      };
      document.addEventListener('mousedown', handleOutside);
      window.addEventListener('keydown', handleKey);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        window.removeEventListener('keydown', handleKey);
      };
    }, [menuOpen, floating, floatingOpen, onCloseFloating]);

    useEffect(() => {
      const clear = () => document.querySelectorAll('.track-drop-hover').forEach((el) => el.classList.remove('track-drop-hover'));
      document.addEventListener('dragend', clear); document.addEventListener('drop', clear);
      return () => { document.removeEventListener('dragend', clear); document.removeEventListener('drop', clear); };
    }, []);
    if (floating && !floatingOpen) {
      return null;
    }

    // «Сообщения» продублированы кнопкой в правом верху titlebar — не дублируем в боковой панели.
    const secondaryNavItems: Array<{
      id: 'feed' | 'discover' | 'history' | 'settings' | 'notifications';
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
    }> = [
      { id: 'feed' as const, label: t('common.subscriptionFeed'), icon: Compass },
      { id: 'history' as const, label: t('common.history'), icon: Clock },
      { id: 'settings' as const, label: t('common.settings'), icon: Settings },
    ];

    const isWaveActive = activeNav.type === 'wave';
    const isLikesActive = activeNav.type === 'likes';

    const handleNav = (nav: NavSection) => {
      onSelectNav(nav);
      setMenuOpen(false);
      if (floating) onCloseFloating();
    };

    const activeStyle: React.CSSProperties = {
      background: `color-mix(in srgb, ${accentColor} 14%, transparent)`,
      color: `color-mix(in srgb, ${accentColor} 70%, white)`,
    };
    const compactActiveStyle: React.CSSProperties = {
      backgroundColor: accentColor,
      color: 'var(--on-accent)',
    };
    const styleFor = (active: boolean) => (active ? (compact ? compactActiveStyle : activeStyle) : undefined);

    const navButtonClass = (active: boolean) =>
      `w-full flex items-center justify-between gap-2 px-2.5 h-[2.5rem] rounded-[0.75rem] text-[13px] font-semibold transition cursor-pointer ${
        active ? 'is-active-nav' : 'text-[color:var(--text-muted)] hover:text-white hover:bg-white/[0.06]'
      }`;

    // Блок C: альбомы и плейлисты — отдельные разделы сайдбара по is_album
    const albums = playlists.filter((pl) => Boolean(pl.is_album));
    const userPlaylists = playlists.filter((pl) => !pl.is_album);

    const renderTile = (pl: ScPlaylist, tileIndex: number) => {
      const active =
        activeNav.type === 'playlist' && String(activeNav.playlistKey) === String(pl.id);
      const cover = getHighResArtwork(pl.artwork_url, 300) || getHighResArtwork(pl.tracks?.find((track) => track.artwork_url)?.artwork_url, 300);
      return (
        <button aria-label={pl.title}
          key={pl.id}
          data-tile-index={tileIndex}
          onDragEnter={(event) => { if ((!myUserId || pl.user?.id === myUserId) && event.dataTransfer.types.includes('application/x-driftune-track')) event.currentTarget.classList.add('track-drop-hover'); }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.classList.remove('track-drop-hover'); }}
          onDragOver={(!myUserId || pl.user?.id === myUserId) ? allowTrackDrop : undefined}
          onDrop={(event) => { event.currentTarget.classList.remove('track-drop-hover'); const track = readTrackDrop(event); if (track && (!myUserId || pl.user?.id === myUserId)) onDropTrack?.(track, Number(pl.id)); }}
          type="button"
          onClick={() => handleNav({ type: 'playlist', playlistKey: pl.id })}
          style={active ? { background: `color-mix(in srgb, ${accentColor} 14%, transparent)` } : undefined}
          className={`w-full flex items-center gap-2.5 px-1.5 h-[2.5rem] rounded-[0.75rem] text-left transition cursor-pointer ${
            active ? 'is-active-nav' : 'hover:bg-white/[0.06]'
          }`}
        >
          {cover ? (
            <ArtworkImage
              src={cover}
              alt=""
              fallbackText={pl.title}
              className="w-8 h-8 rounded-lg shrink-0 bg-zinc-800 border border-white/10"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/[0.06] flex items-center justify-center shrink-0">
              <ListMusic className="w-3.5 h-3.5 text-[color:var(--text-muted)]" />
            </div>
          )}
          <div className="sidebar-playlist-details min-w-0 flex-1">
            <div className="text-xs font-medium truncate">{pl.title}</div>
            <div className="text-[11px] text-[color:var(--text-muted)] truncate">
              {t('common.tracksCount', { count: pl.track_count })}
            </div>
          </div>
        </button>
      );
    };

    const asideBody = (
      <aside
        className={
          'app-sidebar glass flex flex-col select-none rounded-[var(--radius-panel)] p-[0.5rem] ' +
          (compact ? 'sidebar-compact ' : '') +
          (floating
            ? 'sidebar-floating-panel fixed left-[var(--shell-gap)] top-[calc(var(--titlebar-height)_+_var(--shell-gap))] bottom-[calc(var(--player-height)_+_var(--shell-gap)*2)] z-[46] overflow-hidden ' +
              (compact ? 'w-[3.5rem]' : 'w-[16.5rem]')
            : 'm-[var(--shell-gap)] shrink-0 ' + (compact ? 'w-[3.5rem]' : 'w-[15.5rem]'))
        }
      >
        {/* Шапка панели: кикер + «…» действия медиатеки (режим панели циклируется кнопкой в заголовке окна) */}
        <div
          ref={menuRef}
          className="sidebar-header-row relative px-2 pt-2 pb-2 flex items-center justify-between gap-2"
        >
          <span className="sidebar-kicker text-[10px] font-bold uppercase tracking-[0.22em] text-[color:var(--text-muted)]">{t('common.mediaLibrary')}</span>

          <div className="sidebar-header-actions flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
             
              aria-label={t('common.mediaLibraryActions')}
              aria-expanded={menuOpen}
              className="w-7 h-7 rounded-lg text-[color:var(--text-muted)] hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] flex items-center justify-center transition cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {floating && (
              <button
                type="button"
                onClick={onCloseFloating}
               
                aria-label={t('common.hidePanel')}
                className="w-7 h-7 rounded-lg text-[color:var(--text-muted)] hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {menuOpen && (
            <div className="wc-anim-menu sidebar-tools glass-strong absolute left-2 right-2 top-full mt-1.5 rounded-2xl shadow-2xl p-1.5 z-50 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (floating) onCloseFloating();
                  onOpenCustomization();
                }}
                className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] flex items-center gap-2.5 transition cursor-pointer"
              >
                <Palette className="w-4 h-4" style={{ color: accentColor }} />
                {t('common.customizationAndButtons')}
              </button>

              <button
                type="button"
                onClick={() => handleNav({ type: 'notifications' })}
                className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] flex items-center justify-between gap-2.5 transition cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Bell className="w-4 h-4 text-[color:var(--text-muted)]" />
                  {t('common.notifications')}
                </span>
                {unreadNotificationsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold text-white tabular-nums" style={{ background: `color-mix(in srgb, ${accentColor} 45%, transparent)` }}>
                    {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onEnterMiniPlayer();
                }}
                className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] flex items-center gap-2.5 transition cursor-pointer"
              >
                <PictureInPicture2 className="w-4 h-4 text-[color:var(--text-muted)]" />
                {t('common.miniPlayer')}
              </button>

              {isElectron && onQuitApp && (
                <>
                  <div className="my-1 border-t border-white/[0.06]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onQuitApp();
                    }}
                    className="w-full px-3 py-2 rounded-xl text-xs font-semibold text-rose-300 hover:text-rose-200 hover:bg-rose-500/10 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    {t('common.closeApp')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Основная навигация — плоские строки, активная строка в акцентной заливке, как в настройках */}
        <div className="px-1 py-1 space-y-1">
          {/* Моя волна */}
          <button aria-label={t('common.myWave')}
            type="button"
            data-nav="wave"
            onClick={() => handleNav({ type: 'wave' })}
            style={styleFor(isWaveActive)}
            className={navButtonClass(isWaveActive) + ' justify-between'}
          >
            <span className="sidebar-nav-iconwrap flex items-center gap-2.5 min-w-0">
              <NavIconTile active={isWaveActive} accentColor={accentColor}>
                <AudioWaveform
                  className="w-4 h-4"
                  style={isWavePlaying && !isWaveActive ? { color: accentColor } : undefined}
                />
              </NavIconTile>
              <span className="sidebar-nav-label truncate">{t('common.myWave')}</span>
            </span>
            {isWavePlaying && (
              <span
                style={{ backgroundColor: accentColor }}
                className="w-2 h-2 rounded-full animate-pulse"
                aria-hidden="true"
              />
            )}
          </button>

          {/* Мои лайки */}
          <button aria-label={t('common.myLikes')}
            type="button"
            onDragOver={allowTrackDrop}
            onDragEnter={(event) => { if (event.dataTransfer.types.includes('application/x-driftune-track')) event.currentTarget.classList.add('track-drop-hover'); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.classList.remove('track-drop-hover'); }}
            onDrop={(event) => { event.currentTarget.classList.remove('track-drop-hover'); const track = readTrackDrop(event); if (track) onDropTrack?.(track); }}
            data-nav="likes"
            onClick={() => handleNav({ type: 'likes' })}
            style={styleFor(isLikesActive)}
            className={navButtonClass(isLikesActive) + ' justify-between'}
          >
            <span className="sidebar-nav-iconwrap flex items-center gap-2.5 min-w-0">
              <NavIconTile active={isLikesActive} accentColor={accentColor}>
                <Heart className="w-4 h-4" />
              </NavIconTile>
              <span className="sidebar-nav-label truncate">{t('common.myLikes')}</span>
            </span>
            {likesCount > 0 && (
              <span className="sidebar-likes-chip text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-400">
                {formatCompactNumber(likesCount)}
              </span>
            )}
          </button>

          {secondaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav.type === item.id;
            return (
              <button aria-label={item.label}
                key={item.id}
                data-nav={item.id}
               
                type="button"
                onClick={() => handleNav({ type: item.id })}
                style={styleFor(active)}
                className={navButtonClass(active)}
              >
                <span className="sidebar-nav-iconwrap flex items-center gap-2.5 min-w-0">
                  <NavIconTile active={active} accentColor={accentColor}>
                    <Icon className="w-4 h-4" />
                  </NavIconTile>
                  <span className="sidebar-nav-label truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    style={{ background: `color-mix(in srgb, ${accentColor} 45%, transparent)` }}
                    className="sidebar-likes-chip text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full text-white"
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Альбомы и плейлисты — два раздела по is_album; пустой раздел скрыт полностью (блок C) */}
        <div className="flex-1 min-h-0 flex flex-col px-1 pt-1 pb-1">
          <div
            className="sidebar-playlist-icons sidebar-scroll-fade flex-1 min-h-0 overflow-y-auto px-1.5 py-1.5"
            onKeyDown={(event) => {
              const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
              if (!keys.includes(event.key)) return;
              const scope = event.currentTarget;
              const tiles = Array.from(scope.querySelectorAll<HTMLButtonElement>('button[data-tile-index]'));
              if (tiles.length === 0) return;
              const current = tiles.findIndex((tile) => tile === document.activeElement);
              const focusedTile = current >= 0 ? tiles[current] : tiles[0];
              const grid = (focusedTile?.closest('[data-tile-grid]') as HTMLElement | null) ?? focusedTile?.parentElement;
              const columns = event.key === 'ArrowUp' || event.key === 'ArrowDown'
                ? Math.max(1, (grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 1))
                : 1;
              event.preventDefault();
              let next = current < 0 ? 0 : current;
              if (event.key === 'ArrowRight') next = Math.min(tiles.length - 1, current + 1);
              else if (event.key === 'ArrowLeft') next = Math.max(0, current - 1);
              else if (event.key === 'ArrowDown') next = Math.min(tiles.length - 1, current + columns);
              else if (event.key === 'ArrowUp') next = Math.max(0, current - columns);
              else if (event.key === 'Home') next = 0;
              else if (event.key === 'End') next = tiles.length - 1;
              tiles[next]?.focus();
            }}
          >
            {albums.length === 0 && userPlaylists.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-[color:var(--text-muted)]">
                {t('common.playlistsEmpty')}
              </p>
            ) : (
              <>
                {albums.length > 0 && (
                  <>
                    <div className="px-1.5 pt-1.5 pb-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-[color:var(--text-muted)]">
                      {t('library.albumsSection')}
                    </div>
                    <div
                      data-tile-grid
                      className="flex flex-col gap-1 pb-1"
                      role="group"
                      aria-label={t('library.albumsSection')}
                    >
                      {albums.map((pl, index) => renderTile(pl, index))}
                    </div>
                  </>
                )}
                {userPlaylists.length > 0 && (
                  <>
                    <div className="px-1.5 pt-1.5 pb-1.5 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.22em] text-[color:var(--text-muted)]">
                      <span>{t('common.playlists')}</span>
                      <button
                        type="button"
                        onClick={onCreatePlaylist}
                        aria-label={t('common.createPlaylist')}
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-[color:var(--text-muted)] hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] transition cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    <div
                      data-tile-grid
                      className="flex flex-col gap-1"
                      role="group"
                      aria-label={t('common.playlists')}
                    >
                      {userPlaylists.map((pl, index) => renderTile(pl, albums.length + index))}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </aside>
    );

    if (floating) {
      return (
        <>
          <div className="sidebar-floating-backdrop fixed inset-0 z-[45]" onClick={onCloseFloating} />
          {asideBody}
        </>
      );
    }

    return asideBody;
  }
);
