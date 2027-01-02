import { allowTrackDrop, readTrackDrop } from '../utils/trackDrag';
import React, { memo, useEffect, useState } from 'react';
import {
  AudioWaveform,
  ChevronDown,
  Clock,
  Compass,
  Heart,
  ListMusic,
  Plus,
  Settings,
  Upload,
} from 'lucide-react';
import type { ScPlaylist, ScTrack } from '../../shared/types';
import { getHighResArtwork, formatCompactNumber } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { NavRow, SectionLabel } from './NavRow';
import { Tooltip } from './Tooltip';
import {
  buildAlbumSubsections,
  locateAlbum,
  parseSidebarSections,
  serializeSidebarSections,
  visibleSlice,
  SIDEBAR_ROW_LIMIT,
  SIDEBAR_SECTIONS_KEY,
  type SidebarAlbumNode,
} from '../utils/sidebarGroups';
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
  | { type: 'upload' }
  | { type: 'playlist'; playlistKey: string | number }
  | { type: 'track'; trackId: number };

interface SidebarProps {
  onDropTrack?: (track: ScTrack, playlistId?: number) => void;
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  isWavePlaying?: boolean;
  likesCount: number;
  myUserId?: number | null;
  playlists: ScPlaylist[];
  onCreatePlaylist: () => void;
  /** Режим панели: компактная (только иконки). Циклируется одной кнопкой в заголовке окна. */
  compact: boolean;
  /** Плотность интерфейса из настроек оформления (высота строк навигации). */
  density?: 'comfortable' | 'compact';
  floating: boolean;
  floatingOpen: boolean;
  onCloseFloating: () => void;
  accentColor: string;
}

export const Sidebar: React.FC<SidebarProps> = memo(
  ({
    onDropTrack,
    activeNav,
    onSelectNav,
    isWavePlaying = false,
    likesCount,
    myUserId,
    playlists,
    onCreatePlaylist,
    compact,
    density = 'comfortable',
    floating,
    floatingOpen,
    onCloseFloating,
    accentColor,
  }) => {
    const t = useT();
    // Плавающая панель закрывается по Escape и клику по подложке (шапка меню убрана).
    useEffect(() => {
      if (!floating || !floatingOpen) return;
      const handleKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onCloseFloating();
      };
      window.addEventListener('keydown', handleKey);
      return () => window.removeEventListener('keydown', handleKey);
    }, [floating, floatingOpen, onCloseFloating]);

    useEffect(() => {
      const clear = () => document.querySelectorAll('.track-drop-hover').forEach((el) => el.classList.remove('track-drop-hover'));
      document.addEventListener('dragend', clear); document.addEventListener('drop', clear);
      return () => { document.removeEventListener('dragend', clear); document.removeEventListener('drop', clear); };
    }, []);

    // Альбомы и плейлисты — отдельные разделы по is_album; сворачивание разделов
    // хранится в localStorage, группы альбомов по артисту — в памяти (этап 2).
    const [sectionsExpanded, setSectionsExpanded] = useState(() => {
      try {
        return parseSidebarSections(localStorage.getItem(SIDEBAR_SECTIONS_KEY));
      } catch {
        return { albums: true, playlists: true };
      }
    });
    const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<number>>(() => new Set());
    const [showAllAlbums, setShowAllAlbums] = useState<Record<'own' | 'saved', boolean>>({ own: false, saved: false });
    const [showAllPlaylists, setShowAllPlaylists] = useState(false);

    const albums = playlists.filter((pl) => Boolean(pl.is_album));
    const userPlaylists = playlists.filter((pl) => !pl.is_album);
    const albumSubsections = buildAlbumSubsections(albums, myUserId);

    useEffect(() => {
      try {
        localStorage.setItem(SIDEBAR_SECTIONS_KEY, serializeSidebarSections(sectionsExpanded));
      } catch {
        /* no-op */
      }
    }, [sectionsExpanded]);

    // Открытый альбом сам раскрывает свой раздел и группу артиста.
    useEffect(() => {
      if (activeNav.type !== 'playlist') return;
      const loc = locateAlbum(albums, myUserId, activeNav.playlistKey);
      if (loc) {
        setSectionsExpanded((prev) => (prev.albums ? prev : { ...prev, albums: true }));
        const artistId = loc.artistId;
        if (artistId != null) {
          setExpandedGroups((prev) => (prev.has(artistId) ? prev : new Set(prev).add(artistId)));
        }
      } else if (userPlaylists.some((pl) => String(pl.id) === String(activeNav.playlistKey))) {
        setSectionsExpanded((prev) => (prev.playlists ? prev : { ...prev, playlists: true }));
      }
    }, [activeNav, albums, userPlaylists, myUserId]);
    if (floating && !floatingOpen) {
      return null;
    }

    // «Сообщения» продублированы кнопкой в правом верху titlebar — не дублируем в боковой панели.
    const secondaryNavItems: Array<{
      id: 'feed' | 'discover' | 'history' | 'settings' | 'notifications' | 'upload';
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
    }> = [
      { id: 'feed' as const, label: t('common.subscriptionFeed'), icon: Compass },
      { id: 'history' as const, label: t('common.history'), icon: Clock },
      // Загрузка трека — только после входа: без аккаунта страница SoundCloud всё равно попросит войти.
      ...(myUserId ? [{ id: 'upload' as const, label: t('library.uploadTrack'), icon: Upload }] : []),
      { id: 'settings' as const, label: t('common.settings'), icon: Settings },
    ];

    const isWaveActive = activeNav.type === 'wave';
    const isLikesActive = activeNav.type === 'likes';

    const handleNav = (nav: NavSection) => {
      onSelectNav(nav);
      if (floating) onCloseFloating();
    };

    // Сквозной счётчик data-tile-index для стрелочной навигации по плиткам.
    let tileCounter = 0;

    const renderCover = (pl: ScPlaylist, className = 'w-8 h-8 rounded-lg shrink-0 bg-zinc-800 border border-white/10') => {
      const cover = getHighResArtwork(pl.artwork_url, 300) || getHighResArtwork(pl.tracks?.find((track) => track.artwork_url)?.artwork_url, 300);
      return cover ? (
        <ArtworkImage src={cover} alt="" fallbackText={pl.title} className={className} />
      ) : (
        <div className={`${className} bg-zinc-900 border-white/[0.06] flex items-center justify-center`}>
          <ListMusic className="w-3.5 h-3.5 text-[color:var(--text-muted)]" />
        </div>
      );
    };

    const renderTile = (pl: ScPlaylist, tileIndex: number) => {
      const active =
        activeNav.type === 'playlist' && String(activeNav.playlistKey) === String(pl.id);
      const button = (
        <button aria-label={pl.title}
          key={pl.id}
          data-tile-index={tileIndex}
          onDragEnter={(event) => { if ((!myUserId || pl.user?.id === myUserId) && event.dataTransfer.types.includes('application/x-driftune-track')) event.currentTarget.classList.add('track-drop-hover'); }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.classList.remove('track-drop-hover'); }}
          onDragOver={(!myUserId || pl.user?.id === myUserId) ? allowTrackDrop : undefined}
          onDrop={(event) => { event.currentTarget.classList.remove('track-drop-hover'); const track = readTrackDrop(event); if (track && (!myUserId || pl.user?.id === myUserId)) onDropTrack?.(track, Number(pl.id)); }}
          type="button"
          onClick={() => handleNav({ type: 'playlist', playlistKey: pl.id })}
          style={
            compact
              ? active
                ? { outline: '2px solid var(--wc-accent)', outlineOffset: 2 }
                : undefined
              : active
                ? { background: `color-mix(in srgb, ${accentColor} 14%, transparent)`, borderColor: `color-mix(in srgb, ${accentColor} 45%, transparent)` }
                : undefined
          }
          className={
            compact
              ? `mx-auto flex h-[2.5rem] w-[2.5rem] items-center justify-center px-0 rounded-[0.75rem] cursor-pointer transition ${active ? 'is-active-nav' : 'hover:bg-white/[0.06]'}`
              : `w-full flex items-center gap-2.5 px-1.5 ${density === 'compact' ? 'h-[2.5rem]' : 'h-[3rem]'} rounded-[0.75rem] border border-transparent text-left transition cursor-pointer ${
                  active ? 'is-active-nav' : 'hover:bg-white/[0.06]'
                }`
          }
        >
          {renderCover(pl, compact ? 'w-[2.25rem] h-[2.25rem] rounded-lg shrink-0 bg-zinc-800 border border-white/10' : undefined)}
          <div className="sidebar-playlist-details min-w-0 flex-1">
            <div className="text-xs font-medium truncate">{pl.title}</div>
            <div className="text-[11px] text-[color:var(--text-muted)] truncate">
              {t('common.tracksCount', { count: pl.track_count })}
            </div>
          </div>
        </button>
      );
      // Компакт: подсказка с названием у колонки, как у групп альбомов (этап B, п.6).
      return compact ? (
        <Tooltip key={pl.id} label={pl.title} className="w-full justify-center">
          {button}
        </Tooltip>
      ) : (
        button
      );
    };

    // Компактный режим: вместо заголовков разделов — тонкий разделитель.
    const sectionDivider = <div className="mx-2 my-2 h-px bg-white/[0.08]" aria-hidden="true" />;

    const renderLimitButtons = (showCollapse: boolean, hiddenCount: number, onExpand: () => void, onCollapse: () => void) => {
      if (!showCollapse && hiddenCount <= 0) return null;
      return (
        <button
          type="button"
          onClick={showCollapse ? onCollapse : onExpand}
          className={
            compact
              ? 'w-full h-8 px-0 rounded-[0.75rem] text-[10px] font-semibold text-center text-[color:var(--text-secondary)] hover:text-white hover:bg-white/[0.06] transition cursor-pointer'
              : 'w-full h-8 px-2.5 rounded-[0.75rem] text-[11px] font-semibold text-left text-[color:var(--text-secondary)] hover:text-white hover:bg-white/[0.06] transition cursor-pointer'
          }
        >
          {showCollapse ? t('library.collapseList') : t('library.moreCount', { count: hiddenCount })}
        </button>
      );
    };

    // Группа альбомов одного артиста (от двух альбомов): стопка обложек,
    // по клику раскрывается. В компактном режиме обложки раскрываются
    // вертикально в той же колонке, подсказка — название и артист.
    const renderAlbumGroup = (node: Extract<SidebarAlbumNode, { type: 'group' }>) => {
      const open = expandedGroups.has(node.artistId);
      const toggleGroup = () =>
        setExpandedGroups((prev) => {
          const next = new Set(prev);
          if (next.has(node.artistId)) next.delete(node.artistId);
          else next.add(node.artistId);
          return next;
        });
      const first = node.albums[0];
      const second = node.albums[1];
      if (!first || !second) return null;
      if (compact) {
        return (
          <div key={`group-${node.artistId}`} className="flex flex-col items-center gap-1">
            <Tooltip label={`${node.artistName} · ${first.title}`} className="w-full justify-center">
              <button
                type="button"
                onClick={toggleGroup}
                aria-expanded={open}
                aria-label={node.artistName}
                className="relative mx-auto block h-[2.5rem] w-[2.5rem] shrink-0 cursor-pointer"
              >
                {renderCover(first, 'absolute left-0 top-0 w-[2.25rem] h-[2.25rem] rounded-lg bg-zinc-800 border border-white/10')}
                {renderCover(second, 'absolute left-[0.25rem] top-[0.25rem] z-10 w-[2.25rem] h-[2.25rem] rounded-lg bg-zinc-800 border border-white/10')}
                <span
                  className="absolute bottom-0 right-0 z-20 flex h-4 min-w-4 items-center justify-center rounded-full px-0.5 text-[9px] font-bold tabular-nums"
                  style={{ backgroundColor: accentColor, color: 'var(--on-accent)' }}
                >
                  {node.albums.length}
                </span>
              </button>
            </Tooltip>
            {open &&
              node.albums.map((pl) => {
                const active = activeNav.type === 'playlist' && String(activeNav.playlistKey) === String(pl.id);
                return (
                  <Tooltip key={pl.id} label={`${pl.title} — ${node.artistName}`} className="w-full justify-center">
                    <button
                      type="button"
                      data-tile-index={tileCounter++}
                      aria-label={pl.title}
                      onClick={() => handleNav({ type: 'playlist', playlistKey: pl.id })}
                      style={active ? { outline: '2px solid var(--wc-accent)', outlineOffset: 2 } : undefined}
                      className={`mx-auto flex h-[2.5rem] w-[2.5rem] items-center justify-center rounded-[0.75rem] cursor-pointer transition ${active ? 'is-active-nav' : 'hover:bg-white/[0.06]'}`}
                    >
                      {renderCover(pl, 'block w-[2.25rem] h-[2.25rem] rounded-lg bg-zinc-800 border border-white/10')}
                    </button>
                  </Tooltip>
                );
              })}
          </div>
        );
      }
      return (
        <div key={`group-${node.artistId}`}>
          <button
            type="button"
            onClick={toggleGroup}
            aria-expanded={open}
            aria-label={node.artistName}
            className={`w-full flex items-center gap-2.5 px-1.5 ${density === 'compact' ? 'h-[2.5rem]' : 'h-[3rem]'} rounded-[0.75rem] text-left transition cursor-pointer hover:bg-white/[0.06]`}
          >
            <span className="relative block w-[2.25rem] h-8 shrink-0">
              {renderCover(first, 'absolute left-0 top-0 w-8 h-8 rounded-lg bg-zinc-800 border border-white/10')}
              {renderCover(second, 'absolute left-1 top-0 z-10 w-8 h-8 rounded-lg bg-zinc-800 border border-white/10')}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium truncate">{node.artistName}</span>
              <span className="block text-[11px] text-[color:var(--text-muted)] truncate">
                {t('library.albumsCount', { count: node.albums.length })}
              </span>
            </span>
            <ChevronDown className={`w-4 h-4 shrink-0 text-[color:var(--text-muted)] transition-transform ${open ? '' : '-rotate-90'}`} />
          </button>
          {open && (
            <div className="ml-[0.75rem] mt-1 flex flex-col gap-1 border-l border-white/[0.08] pl-1.5">
              {node.albums.map((pl) => renderTile(pl, tileCounter++))}
            </div>
          )}
        </div>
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

        {/* Основная навигация — плоские строки, активная строка в акцентной заливке, как в настройках */}
        <div className={compact ? 'px-0 py-1 space-y-1' : 'px-1 py-1 space-y-1'}>
          {/* Моя волна */}
          <NavRow
            aria-label={t('common.myWave')}
            data-nav="wave"
            onClick={() => handleNav({ type: 'wave' })}
            active={isWaveActive}
            compact={compact}
            density={density}
            accent={accentColor}
            icon={
              <AudioWaveform
                className="w-4 h-4"
                style={isWavePlaying && !isWaveActive ? { color: accentColor } : undefined}
              />
            }
            trailing={
              isWavePlaying ? (
                compact ? (
                  <span
                    style={{ backgroundColor: isWaveActive ? 'var(--on-accent)' : accentColor }}
                    className="absolute right-1 top-1 w-2 h-2 rounded-full animate-pulse"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    style={{ backgroundColor: accentColor }}
                    className="w-2 h-2 rounded-full animate-pulse"
                    aria-hidden="true"
                  />
                )
              ) : undefined
            }
          >
            {t('common.myWave')}
          </NavRow>

          {/* Мои лайки */}
          <NavRow
            aria-label={t('common.myLikes')}
            onDragOver={allowTrackDrop}
            onDragEnter={(event) => { if (event.dataTransfer.types.includes('application/x-driftune-track')) event.currentTarget.classList.add('track-drop-hover'); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) event.currentTarget.classList.remove('track-drop-hover'); }}
            onDrop={(event) => { event.currentTarget.classList.remove('track-drop-hover'); const track = readTrackDrop(event); if (track) onDropTrack?.(track); }}
            data-nav="likes"
            onClick={() => handleNav({ type: 'likes' })}
            active={isLikesActive}
            compact={compact}
            density={density}
            accent={accentColor}
            icon={<Heart className="w-4 h-4" />}
            trailing={
              likesCount > 0 ? (
                compact ? (
                  <span
                    style={{ backgroundColor: isLikesActive ? 'var(--on-accent)' : accentColor }}
                    className="absolute right-1 top-1 w-2 h-2 rounded-full"
                    aria-hidden="true"
                  />
                ) : (
                  <span className="sidebar-likes-chip text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-400">
                    {formatCompactNumber(likesCount)}
                  </span>
                )
              ) : undefined
            }
          >
            {t('common.myLikes')}
          </NavRow>

          {secondaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav.type === item.id;
            return (
              <NavRow
                aria-label={item.label}
                key={item.id}
                data-nav={item.id}
                onClick={() => handleNav({ type: item.id })}
                active={active}
                compact={compact}
                density={density}
                accent={accentColor}
                icon={<Icon className="w-4 h-4" />}
                trailing={
                  item.badge !== undefined && item.badge > 0 ? (
                    <span
                      style={{ background: `color-mix(in srgb, ${accentColor} 45%, transparent)` }}
                      className="sidebar-likes-chip text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full text-white"
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : undefined
                }
              >
                {item.label}
              </NavRow>
            );
          })}
        </div>

        {/* Альбомы и плейлисты — два раздела по is_album; пустой раздел скрыт полностью (блок C) */}
        <div className={'flex-1 min-h-0 flex flex-col pt-1 pb-1 ' + (compact ? 'px-0' : 'px-1')}>
          <div
            className={'sidebar-playlist-icons sidebar-scroll-fade flex-1 min-h-0 overflow-y-auto ' + (compact ? 'px-0 py-1' : 'px-1.5 py-1.5')}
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
                    {compact ? (
                      sectionDivider
                    ) : (
                      <SectionLabel
                        className="px-1.5 pt-1.5 pb-1.5"
                        collapsed={!sectionsExpanded.albums}
                        onToggle={() => setSectionsExpanded((prev) => ({ ...prev, albums: !prev.albums }))}
                        count={albums.length}
                      >
                        {t('library.albumsSection')}
                      </SectionLabel>
                    )}
                    {(compact || sectionsExpanded.albums) &&
                      albumSubsections.map((sub) => {
                        const { visible, hiddenCount } = visibleSlice(sub.nodes, showAllAlbums[sub.kind]);
                        return (
                          <div key={sub.kind} className="pb-1">
                            {!compact && (
                              <SectionLabel className="px-2.5 pt-2 pb-1">
                                {sub.kind === 'own' ? t('library.mySection') : t('library.savedSection')}
                              </SectionLabel>
                            )}
                            <div
                              data-tile-grid
                              className="flex flex-col gap-1"
                              role="group"
                              aria-label={t('library.albumsSection')}
                            >
                              {visible.map((node) => (node.type === 'group' ? renderAlbumGroup(node) : renderTile(node.playlist, tileCounter++)))}
                            </div>
                            {renderLimitButtons(
                              showAllAlbums[sub.kind] && sub.nodes.length > SIDEBAR_ROW_LIMIT,
                              hiddenCount,
                              () => setShowAllAlbums((prev) => ({ ...prev, [sub.kind]: true })),
                              () => setShowAllAlbums((prev) => ({ ...prev, [sub.kind]: false })),
                            )}
                          </div>
                        );
                      })}
                  </>
                )}
                {userPlaylists.length > 0 && (
                  <>
                    {compact ? (
                      <>
                        {sectionDivider}
                        <Tooltip label={t('common.createPlaylist')} className="block w-full">
                        <button
                          type="button"
                          onClick={onCreatePlaylist}
                          aria-label={t('common.createPlaylist')}
                          className="mx-auto flex h-8 w-[2.5rem] items-center justify-center rounded-[0.75rem] text-[color:var(--text-muted)] hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] transition cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        </Tooltip>
                      </>
                    ) : (
                      <SectionLabel
                        className="px-1.5 pt-1.5 pb-1.5"
                        collapsed={!sectionsExpanded.playlists}
                        onToggle={() => setSectionsExpanded((prev) => ({ ...prev, playlists: !prev.playlists }))}
                        count={userPlaylists.length}
                        action={
                          <button
                            type="button"
                            onClick={onCreatePlaylist}
                            aria-label={t('common.createPlaylist')}
                            className="w-6 h-6 rounded-lg flex items-center justify-center text-[color:var(--text-muted)] hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] transition cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        }
                      >
                        {t('common.playlists')}
                      </SectionLabel>
                    )}
                    {(compact || sectionsExpanded.playlists) && (
                      <>
                        <div
                          data-tile-grid
                          className="flex flex-col gap-1"
                          role="group"
                          aria-label={t('common.playlists')}
                        >
                          {visibleSlice(userPlaylists, showAllPlaylists).visible.map((pl) => renderTile(pl, tileCounter++))}
                        </div>
                        {renderLimitButtons(
                          showAllPlaylists && userPlaylists.length > SIDEBAR_ROW_LIMIT,
                          visibleSlice(userPlaylists, showAllPlaylists).hiddenCount,
                          () => setShowAllPlaylists(true),
                          () => setShowAllPlaylists(false),
                        )}
                      </>
                    )}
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
