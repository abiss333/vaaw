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
  MessageSquare,
  Palette,
  PanelLeft,
  PanelLeftClose,
  PictureInPicture2,
  Plus,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { ScPlaylist, ScTrack } from '../../shared/types';
import { getHighResArtwork } from '../utils/format';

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
  | { type: 'settings' }
  | { type: 'playlist'; playlistKey: string | number };

interface SidebarProps {
  minimal?: boolean;
  accountName?: string;
  isDemoMode?: boolean;
  onDropTrack?: (track: ScTrack, playlistId?: number) => void;
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  onOpenMyProfile: () => void;
  isWavePlaying?: boolean;
  likesCount: number;
  unreadMessagesCount: number;
  unreadNotificationsCount: number;
  myUserId?: number | null;
  playlists: ScPlaylist[];
  onCreatePlaylist: () => void;
  onOpenCustomization: () => void;
  onOpenEqualizer: () => void;
  onEnterMiniPlayer: () => void;
  onQuitApp?: () => void;
  isElectron: boolean;
  floating: boolean;
  floatingOpen: boolean;
  onToggleFloatingMode: () => void;
  onCloseFloating: () => void;
  accentColor: string;
}

export const Sidebar: React.FC<SidebarProps> = memo(
  ({
    onDropTrack,
    minimal = false,
    accountName,
    isDemoMode,
    onOpenMyProfile,
    activeNav,
    onSelectNav,
    isWavePlaying = false,
    likesCount,
    unreadMessagesCount,
    unreadNotificationsCount,
    myUserId,
    playlists,
    onCreatePlaylist,
    onOpenCustomization,
    onOpenEqualizer,
    onEnterMiniPlayer,
    onQuitApp,
    isElectron,
    floating,
    floatingOpen,
    onToggleFloatingMode,
    onCloseFloating,
    accentColor,
  }) => {
    const [compact, setCompact] = useState(() => { const saved = localStorage.getItem('wc-sidebar-compact'); return saved === null ? !minimal : saved !== '0'; });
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

    const secondaryNavItems: Array<{
      id: 'feed' | 'discover' | 'messages' | 'history' | 'settings' | 'notifications';
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
    }> = [
      { id: 'feed', label: 'Лента подписок', icon: Compass },
      {
        id: 'messages',
        label: 'Сообщения',
        icon: MessageSquare,
        badge: unreadMessagesCount,
      },
      { id: 'history', label: 'История', icon: Clock },
      ...(minimal ? [{ id: 'notifications' as const, label: 'Уведомления', icon: Bell, badge: unreadNotificationsCount }] : []),
      { id: 'settings', label: 'Настройки', icon: Settings },
    ];

    const isWaveActive = activeNav.type === 'wave';
    const isLikesActive = activeNav.type === 'likes';

    const handleNav = (nav: NavSection) => {
      onSelectNav(nav);
      setMenuOpen(false);
      if (floating) onCloseFloating();
    };

    const activeRowStyle = {
      background: `linear-gradient(90deg, color-mix(in srgb, ${accentColor} 19%, transparent) 0%, color-mix(in srgb, ${accentColor} 5%, transparent) 100%)`,
      borderColor: `color-mix(in srgb, ${accentColor} 40%, transparent)`,
    };

    const asideBody = (
      <aside
        style={{ backgroundColor: 'var(--bg-sidebar)' }}
        className={'app-sidebar ' + (compact ? 'sidebar-compact ' : '') + (
          floating
            ? 'sidebar-floating-panel fixed top-14 left-3 bottom-[98px] w-[264px] z-40 flex flex-col rounded-2xl border select-none overflow-hidden'
            : 'w-[248px] shrink-0 flex flex-col border-r border-white/[0.06] select-none'
        )}
      >
        {/* Library Header (Pin/Float toggle + quick tools menu) */}
        <div
          ref={menuRef}
          className="relative px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2"
        >
          <button title={compact ? 'Развернуть панель' : 'Компактная панель'} onClick={() => { setCompact(!compact); localStorage.setItem('wc-sidebar-compact', compact ? '0' : '1'); }} className="sidebar-size-toggle p-1 rounded hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] cursor-pointer"><PanelLeft className="w-4 h-4" /></button>

          <div className="flex items-center gap-1">

            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              title="Действия медиатеки"
              aria-label="Действия медиатеки"
              aria-expanded={menuOpen}
              className="w-6 h-6 rounded-md hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleFloatingMode}
              title={
                floating
                  ? 'Закрепить медиатеку обратно сбоку'
                  : 'Сделать медиатеку всплывающим окном'
              }
              className="w-6 h-6 rounded-md hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer"
            >
              {floating ? (
                <PanelLeft className="w-3.5 h-3.5" />
              ) : (
                <PanelLeftClose className="w-3.5 h-3.5" />
              )}
            </button>

            {floating && (
              <button
                type="button"
                onClick={onCloseFloating}
                title="Скрыть окно медиатеки"
                className="w-6 h-6 rounded-md hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-zinc-400 hover:text-white flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {menuOpen && (
            <div className="sidebar-tools absolute left-3 right-3 top-full mt-1.5 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,#13131d)]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 z-50 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (floating) onCloseFloating();
                  onOpenCustomization();
                }}
                className="w-full px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] flex items-center gap-2 cursor-pointer"
              >
                <Palette className="w-3.5 h-3.5" style={{ color: accentColor }} />
                Кастомизация и кнопки
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (floating) onCloseFloating();
                  onOpenEqualizer();
                }}
                className="w-full px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] flex items-center gap-2 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
                Эквалайзер (10 полос)
              </button>

              <button
                type="button"
                onClick={() => handleNav({ type: 'notifications' })}
                className="w-full px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Bell className="w-3.5 h-3.5 text-zinc-400" />
                  Уведомления
                </span>
                {unreadNotificationsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md wc-accent-bg text-[10px] font-bold text-white tabular-nums">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onEnterMiniPlayer();
                }}
                className="w-full px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] flex items-center gap-2 cursor-pointer"
              >
                <PictureInPicture2 className="w-3.5 h-3.5 text-zinc-400" />
                Мини-плеер
              </button>

              {isElectron && onQuitApp && (
                <>
                  <div className="my-1 border-t border-white/[0.07]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onQuitApp();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl text-xs text-rose-300 hover:bg-rose-500/15 flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Закрыть Driftune
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Main navigation */}
        <div className="p-3 space-y-1.5">
          {/* 2. Моя волна */}
          <button
            type="button"
            data-nav="wave" title="Моя волна"
            onClick={() => handleNav({ type: 'wave' })}
            style={isWaveActive ? activeRowStyle : undefined}
            className={`sidebar-nav-btn w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium border transition cursor-pointer ${
              isWaveActive
                ? 'text-white shadow-sm is-active-nav'
                : 'text-zinc-300 hover:text-white wc-track-row wc-row-border'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <AudioWaveform
                className="w-4 h-4 shrink-0"
                style={isWaveActive || isWavePlaying ? { color: accentColor } : undefined}
              />
              Моя волна
            </span>
            {isWavePlaying && (
              <span
                style={{ backgroundColor: accentColor }}
                className="w-2 h-2 rounded-full animate-pulse"
                title="Волна играет"
              />
            )}
          </button>

          {/* 3. Мои лайки */}
          <button
            type="button"
            onDragOver={allowTrackDrop}
            onDragEnter={(event) => { if (event.dataTransfer.types.includes('application/x-driftune-track')) event.currentTarget.classList.add('track-drop-hover'); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.classList.remove('track-drop-hover'); }}
            onDrop={(event) => { event.currentTarget.classList.remove('track-drop-hover'); const track = readTrackDrop(event); if (track) onDropTrack?.(track); }}
            data-nav="likes" title="Мои лайки"
            onClick={() => handleNav({ type: 'likes' })}
            style={isLikesActive ? activeRowStyle : undefined}
            className={`sidebar-nav-btn w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium border transition cursor-pointer ${
              isLikesActive
                ? 'text-white shadow-sm is-active-nav'
                : 'text-zinc-300 hover:text-white wc-track-row wc-row-border'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Heart
                className="w-4 h-4 shrink-0"
                style={isLikesActive ? { color: accentColor } : undefined}
              />
              Мои лайки
            </span>
            {likesCount > 0 && (
              <span
                style={
                  isLikesActive
                    ? { backgroundColor: `color-mix(in srgb, ${accentColor} 25%, transparent)`, color: '#fff' }
                    : undefined
                }
                className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                  isLikesActive ? '' : 'bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] text-zinc-300'
                }`}
              >
                {likesCount}
              </span>
            )}
          </button>

          {secondaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav.type === item.id;
            return (
              <button
                key={item.id}
                data-nav={item.id}
                title={item.label}
                type="button"
                onClick={() => handleNav({ type: item.id })}
                style={active ? activeRowStyle : undefined}
                className={`sidebar-nav-btn w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium border transition cursor-pointer ${
                  active
                    ? 'text-white shadow-sm is-active-nav'
                    : 'text-zinc-300 hover:text-white wc-track-row wc-row-border'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span style={active ? { color: accentColor } : undefined}>
                    <Icon className="w-4 h-4 shrink-0" />
                  </span>
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    style={
                      active
                        ? { backgroundColor: `color-mix(in srgb, ${accentColor} 25%, transparent)`, color: '#fff' }
                        : { backgroundColor: `color-mix(in srgb, ${accentColor} 15%, transparent)`, color: 'var(--wc-accent-light)' }
                    }
                    className="text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md"
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Playlists */}
        <div className="flex-1 min-h-0 flex flex-col px-3 pt-2 pb-3">
          <div className="px-2 pb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            <span>Плейлисты</span>
            <button
              type="button"
              onClick={onCreatePlaylist}
              title="Создать плейлист"
              className="w-5 h-5 rounded-md hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="sidebar-playlist-icons flex-1 overflow-y-auto gap-2 content-start grid grid-cols-4">
            {playlists.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-zinc-500">
                Здесь появятся ваши плейлисты
              </p>
            ) : (
              playlists.map((pl) => {
                const active =
                  activeNav.type === 'playlist' && String(activeNav.playlistKey) === String(pl.id);
                const cover = getHighResArtwork(pl.artwork_url, pl.user?.avatar_url);
                return (
                  <button
                    key={pl.id}
                    title={pl.title}
                    onDragEnter={(event) => { if ((!myUserId || pl.user?.id === myUserId) && event.dataTransfer.types.includes('application/x-driftune-track')) event.currentTarget.classList.add('track-drop-hover'); }}
                    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.classList.remove('track-drop-hover'); }}
                    onDragOver={(!myUserId || pl.user?.id === myUserId) ? allowTrackDrop : undefined}
                    onDrop={(event) => { event.currentTarget.classList.remove('track-drop-hover'); const track = readTrackDrop(event); if (track && (!myUserId || pl.user?.id === myUserId)) onDropTrack?.(track, Number(pl.id)); }}
                    type="button"
                    onClick={() => handleNav({ type: 'playlist', playlistKey: pl.id })}
                    style={active ? activeRowStyle : undefined}
                    className={`w-full flex items-center justify-center p-1.5 rounded-xl text-left border transition cursor-pointer ${
                      active
                        ? 'text-white'
                        : 'text-zinc-300 hover:text-white wc-track-row wc-row-border'
                    }`}
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="w-8 h-8 rounded-lg object-cover shrink-0 bg-zinc-800 border border-white/10"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-zinc-800/80 border border-white/10 flex items-center justify-center shrink-0">
                        <ListMusic className="w-3.5 h-3.5 text-zinc-500" />
                      </div>
                    )}
                    <div className="sidebar-playlist-details hidden">
                      <div className="text-xs font-medium truncate">{pl.title}</div>
                      <div className="text-[11px] text-zinc-500 truncate">
                        {pl.track_count} треков
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
        {minimal && <button type="button" className="sidebar-account" title="Открыть профиль" onClick={onOpenMyProfile}><span className="sidebar-account-avatar">{(accountName || 'W').slice(0, 1).toUpperCase()}</span><span className="sidebar-account-text"><strong>{accountName || 'Профиль'}</strong><small>{isDemoMode ? 'Демо-режим' : 'SoundCloud'}</small></span></button>}
      </aside>
    );

    if (floating) {
      return (
        <>
          <div className="sidebar-floating-backdrop fixed inset-0 z-30" onClick={onCloseFloating} />
          {asideBody}
        </>
      );
    }

    return asideBody;
  }
);
