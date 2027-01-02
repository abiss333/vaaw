import { TrackActionMenu } from './TrackActionMenu';
import { startTrackDrag } from '../utils/trackDrag';
import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FolderPlus,
  ListPlus,
  Music,
  MoreHorizontal,
  Pause,
  Play,
  Repeat2,
  Trash2,
} from 'lucide-react';
import type { ScTrack } from '../../shared/types';
import { formatCompactNumber, formatDuration, getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { PopHeart } from './PopHeart';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';
import { UserLink } from './EntityLink';

export interface TrackRowMeta {
  track: ScTrack;
  subtitleRight?: string;
  badgeText?: string;
  /** Репостеры поимённо (бейдж ленты, этап 6): имена — ссылки на профили. */
  badgeUsers?: Array<{ id?: number; name: string }>;
}

interface TrackListProps {
  onDislike?: (track: ScTrack) => void;
  hideNumbers?: boolean;
  rows: TrackRowMeta[];
  currentTrackId?: number;
  isPlaying: boolean;
  likedSet: Set<number>;
  repostedSet?: Set<number>;
  density?: 'comfortable' | 'compact';
  accentColor?: string;
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike: (track: ScTrack) => void;
  onToggleRepost?: (track: ScTrack) => void;
  onAddToPlaylist?: (track: ScTrack) => void;
  onRemoveFromPlaylist?: (track: ScTrack) => void;
  onAddToQueue: (track: ScTrack, where?: 'next' | 'last') => void;
  onOpenArtist?: (userId: number) => void;
  /** Открыть внутриприложенную страницу трека по клику на название. */
  onOpenTrack?: (track: ScTrack) => void;
  onOpenLyrics?: (track: ScTrack) => void;
  /** ID текущего пользователя: пункт «Редактировать трек» виден только на своих треках. */
  myUserId?: number | null;
  /** Открыть редактирование своего трека во встроенном виде SoundCloud. */
  onEditTrack?: (track: ScTrack) => void;
  emptyTitle?: string;
  emptySubtitle?: string;
  /** Если задан — под пустым состоянием показывается CTA-кнопка. */
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}

interface TrackRowProps {
  row: TrackRowMeta;
  hideNumbers?: boolean;
  isActive: boolean;
  isTrackPlaying: boolean;
  isLiked: boolean;
  isReposted: boolean;
  density: 'comfortable' | 'compact';
  accentColor: string;
  flatTracks: ScTrack[];
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike: (track: ScTrack) => void;
  onToggleRepost?: (track: ScTrack) => void;
  onAddToPlaylist?: (track: ScTrack) => void;
  onRemoveFromPlaylist?: (track: ScTrack) => void;
  onAddToQueue: (track: ScTrack, where?: 'next' | 'last') => void;
  onOpenArtist?: (userId: number) => void;
  onOpenTrack?: (track: ScTrack) => void;
  onContextMenuTrack: (e: React.MouseEvent, track: ScTrack) => void;
}

const TrackRow = memo<TrackRowProps>(
  ({
    row,
    isActive,
    isTrackPlaying,
    isLiked,
    isReposted,
    density,
    accentColor,
    flatTracks,
    onPlayTrack,
    onTogglePlayPause,
    onToggleLike,
    onToggleRepost,
    onAddToPlaylist,
    onRemoveFromPlaylist,
    onAddToQueue,
    onOpenArtist,
    onOpenTrack,
    onContextMenuTrack,
  }) => {
    const { track, subtitleRight, badgeText, badgeUsers } = row;
    const art = getHighResArtwork(track.artwork_url, 300);
    const compact = density === 'compact';

    const handleRowClick = () => {
      if (isActive) onTogglePlayPause();
      else onPlayTrack(track, flatTracks);
    };

    return (
      <div
        data-active={isActive || undefined}
        draggable
        onDragStart={(event) => startTrackDrag(event, track)}
        onClick={handleRowClick}
        onContextMenu={(e) => onContextMenuTrack(e, track)}
        style={
          isActive
            ? {
                backgroundColor: `color-mix(in srgb, ${accentColor} 18%, transparent)`,
              }
            : undefined
        }
        className={`track-row-opt @container group grid grid-cols-[2.5rem_minmax(0,1fr)_6rem_4.5rem_5rem_3.25rem_1.75rem] items-center gap-x-4 px-4 ${
          compact ? 'h-[2.75rem]' : 'h-[3.375rem]'
        } rounded-[var(--radius-row)] transition select-none cursor-pointer`}
      >
        {/* Cover + Play overlay */}
        <div
          className={`track-row-art relative ${
            compact ? 'w-9 h-9' : 'w-10 h-10'
          } rounded-lg overflow-hidden shrink-0 bg-zinc-800 border border-white/[0.08]`}
        >
          {art ? (
            <ArtworkImage src={art} alt="" fallbackText={track.title} className="w-full h-full" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Music className="w-4 h-4 text-[color:var(--text-muted)]" />
            </div>
          )}
          <button
            type="button"
            aria-label={isTrackPlaying ? t('library.trackPauseAria', { title: track.title }) : t('library.trackListenAria', { title: track.title })}
            onClick={(e) => {
              e.stopPropagation();
              handleRowClick();
            }}
            className="absolute inset-0 bg-black/55 flex items-center justify-center transition opacity-0 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
          >
            {isTrackPlaying ? (
              <Pause className="w-4 h-4 text-white fill-white" />
            ) : (
              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
            )}
          </button>
        </div>

        {/* Title & Artist (+ hover-утилиты у правого края ячейки) */}
        <div className="track-row-info relative min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Tooltip label={track.title} className="w-full min-w-0">
              {onOpenTrack ? (
                <button
                  type="button"
                  data-track-title
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenTrack(track);
                  }}
                  className={`block max-w-full min-w-[6ch] truncate text-left text-[13px] font-medium cursor-pointer hover:underline ${isActive ? '' : 'text-zinc-100'}`}
                  style={{ lineHeight: 'normal', ...(isActive ? { color: accentColor } : undefined) }}
                >
                  {track.title}
                </button>
              ) : (
                <span
                  className={`text-[13px] font-medium min-w-[6ch] truncate ${isActive ? '' : 'text-zinc-100'}`}
                  style={isActive ? { color: accentColor } : undefined}
                >
                  {track.title}
                </span>
              )}
            </Tooltip>
            {badgeText && (
              <Tooltip label={badgeText} className="w-full min-w-0"><span className="min-w-0 max-w-[45%] truncate text-[10px] px-1.5 py-0.5 rounded bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] text-zinc-300">
                {badgeUsers?.length ? (
                  <>
                    {t('shared.repostBadgePrefix')}{' '}
                    {badgeUsers.slice(0, 2).map((u, i) => (
                      <React.Fragment key={`${u.name}-${i}`}>
                        {i > 0 && ', '}
                        <UserLink userId={u.id} onOpen={onOpenArtist} className="hover:text-white">{u.name}</UserLink>
                      </React.Fragment>
                    ))}
                    {badgeUsers.length > 2 ? ` +${badgeUsers.length - 2}` : ''}
                  </>
                ) : badgeText}
              </span></Tooltip>
            )}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 text-xs text-zinc-400 truncate">
            {track.user?.id && onOpenArtist ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenArtist(track.user.id);
                }}
                className="truncate hover:text-white hover:underline cursor-pointer"
              >
                {track.user?.username || 'Unknown Artist'}
              </button>
            ) : (
              <Tooltip label={track.user?.username || 'Unknown Artist'} className="w-full min-w-0"><span className="truncate">{track.user?.username || 'Unknown Artist'}</span></Tooltip>
            )}
            {track.user?.verified && <CheckCircle2 className="w-3 h-3 text-sky-400 shrink-0" />}

          </div>
          <div className="absolute right-0 top-1/2 -translate-y-1/2 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {onAddToPlaylist && (
              <Tooltip label={t('library.addToPlaylist')}><button aria-label={t('library.addToPlaylist')}
                type="button"
                onClick={() => onAddToPlaylist(track)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[color:var(--text-muted)] hover:text-zinc-100 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] opacity-0 group-hover:opacity-100 transition cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button></Tooltip>
            )}

            {onRemoveFromPlaylist && (
              <Tooltip label={t('library.trackRemoveFromPlaylistTitle')}><button aria-label={t('library.trackDeleteFromPlaylistAria')}
                type="button"
                onClick={() => onRemoveFromPlaylist(track)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[color:var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button></Tooltip>
            )}

            <Tooltip label={t('player.nowPlayingAddToQueueAria')}><button aria-label={t('player.nowPlayingAddToQueueAria')}
              type="button"
              onClick={() => onAddToQueue(track)}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[color:var(--text-muted)] hover:text-zinc-100 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] opacity-0 group-hover:opacity-100 transition cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5" />
            </button></Tooltip>
          </div>
        </div>

        {/* Plays / Timestamp — фиксированная колонка 6rem (ниже 560px контейнера скрыта, но колонка сохраняется) */}
        <div className="track-row-stats invisible @[560px]:visible min-w-0 text-[11px] text-[color:var(--text-secondary)] tabular-nums">
          {subtitleRight ? (
            <span className="block text-right whitespace-nowrap truncate text-zinc-400 tabular-nums">{subtitleRight}</span>
          ) : track.playback_count ? (
            <Tooltip label={t('library.trackListenCountTooltip')} className="w-full"><span className="flex items-center gap-1 justify-end whitespace-nowrap tabular-nums">
              <Play className="w-3 h-3 shrink-0 text-[color:var(--text-muted)]" />
              {formatCompactNumber(track.playback_count)}
            </span></Tooltip>
          ) : (
            <span aria-hidden="true" />
          )}
        </div>

        {/* Repost */}
        {onToggleRepost ? (
          <Tooltip label={isReposted ? t('library.unrepostTrack') : t('library.repostTrack')} className="w-full"><button aria-label={track.reposts_count && track.reposts_count > 0
              ? `${isReposted ? t('library.unrepostTrack') : t('library.repostTrack')}: ${formatCompactNumber(track.reposts_count)}`
              : isReposted ? t('library.unrepostTrack') : t('library.repostTrack')}
            type="button"
            onClick={(e) => { e.stopPropagation(); onToggleRepost(track); }}
            className={`h-7 w-full px-1.5 rounded-lg flex items-center gap-1 text-[11px] tabular-nums transition cursor-pointer justify-end whitespace-nowrap ${
              isReposted
                ? 'text-emerald-400 hover:text-emerald-300'
                : 'text-[color:var(--text-muted)] hover:text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)]'
            }`}
          >
            <Repeat2 className="w-3.5 h-3.5 shrink-0" />
            {track.reposts_count !== undefined && track.reposts_count > 0 && (
              <span className="hidden sm:inline text-[color:var(--text-secondary)]" aria-hidden="true">{formatCompactNumber(track.reposts_count)}</span>
            )}
          </button></Tooltip>
        ) : (
          <span aria-hidden="true" />
        )}

        {/* Like */}
        <Tooltip label={isLiked ? t('library.trackUnlikeLong') : t('library.trackLikeLong')} className="w-full"><button aria-label={track.likes_count && track.likes_count > 0
          ? `${isLiked ? t('library.trackUnlikeLong') : t('library.trackLikeLong')}: ${formatCompactNumber(track.likes_count)}`
          : isLiked ? t('library.trackUnlikeLong') : t('library.trackLikeLong')}
          type="button"
          onClick={(e) => { e.stopPropagation(); onToggleLike(track); }}
          data-track-like
          style={
            isLiked
              ? {
                  color: 'var(--wc-accent-light)',
                }
              : undefined
          }
          className={`h-7 w-full px-1.5 rounded-lg flex items-center gap-1 text-[11px] tabular-nums transition cursor-pointer justify-end whitespace-nowrap ${
            isLiked ? '' : 'text-[color:var(--text-muted)] hover:text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)]'
          }`}
        >
          <PopHeart
            size={14}
            liked={isLiked}
            likedFill={accentColor}
            className="w-3.5 h-3.5 shrink-0"
          />
          {track.likes_count !== undefined && track.likes_count > 0 && (
            <span className="hidden sm:inline text-[color:var(--text-secondary)]" aria-hidden="true">{formatCompactNumber(track.likes_count)}</span>
          )}
        </button></Tooltip>

        {/* Duration */}
        <span className="track-row-duration text-right text-xs text-zinc-400 tabular-nums" onClick={(e) => e.stopPropagation()}>
          {formatDuration(track.duration)}
        </span>

        {/* More */}
        <Tooltip label={t('library.trackActionsTitle')}><button type="button" aria-label={t('library.trackActionsAria', { title: track.title })} onClick={(e) => onContextMenuTrack(e, track)} className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] cursor-pointer"><MoreHorizontal className="w-4 h-4" /></button></Tooltip>
      </div>
    );
  }
);

export const TrackList: React.FC<TrackListProps> = memo(
  ({
    rows,
    currentTrackId,
    isPlaying,
    likedSet,
    repostedSet,
    density = 'comfortable',
    accentColor = '#ff5500',
    onPlayTrack,
    onTogglePlayPause,
    onToggleLike,
    onToggleRepost,
    onAddToPlaylist,
    onRemoveFromPlaylist,
    onAddToQueue,
    onOpenArtist,
    onOpenTrack,
    onOpenLyrics,
    myUserId,
    onEditTrack,
    onDislike,
    emptyTitle = t('library.tracksNotFoundEmptyTitle'),
    emptySubtitle = t('library.tracksNotFoundEmptySubtitle'),
    emptyActionLabel,
    onEmptyAction,
  }) => {
    const flatTracks = useMemo(() => rows.map((r) => r.track), [rows]);
    const [ctxMenu, setCtxMenu] = useState<{ track: ScTrack; x: number; y: number } | null>(null);

    const handleContextMenuTrack = useCallback((e: React.MouseEvent, track: ScTrack) => {
      e.preventDefault();
      e.stopPropagation();
      const menuW = 246;
      const menuH = 440;
      const clampedX = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
      const clampedY = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
      setCtxMenu({ track, x: clampedX, y: clampedY });
    }, []);

    if (rows.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center rounded-2xl border wc-row-border bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)]">
          <div className="w-12 h-12 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] flex items-center justify-center mb-3">
            <Music className="w-6 h-6 text-[color:var(--text-muted)]" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-200">{emptyTitle}</h3>
          <p className="text-xs text-[color:var(--text-muted)] mt-1 max-w-sm">{emptySubtitle}</p>
          {emptyActionLabel && onEmptyAction && (
            <button
              type="button"
              onClick={onEmptyAction}
              className="mt-4 h-9 px-5 rounded-xl text-xs font-bold text-white transition cursor-pointer hover:brightness-110 inline-flex items-center gap-2"
              style={{ background: 'color-mix(in srgb, var(--wc-accent) 85%, #000)' }}
            >
              {emptyActionLabel}
            </button>
          )}
        </div>
      );
    }

    const ctxTrack = ctxMenu?.track || null;
    const ctxIsActive = ctxTrack ? ctxTrack.id === currentTrackId : false;
    const ctxIsPlaying = ctxIsActive && isPlaying;
    const ctxIsLiked = ctxTrack ? likedSet.has(ctxTrack.id) : false;
    const ctxIsReposted = ctxTrack ? (repostedSet?.has(ctxTrack.id) ?? false) : false;

    return (
      <>
        <div className="space-y-1.5 wc-rows-stagger">
          {rows.map((row, idx) => {
            const isActive = row.track.id === currentTrackId;
            return (
              <TrackRow
                key={`${row.track.id}-${idx}`}
                row={row}
                isActive={isActive}
                isTrackPlaying={isActive && isPlaying}
                isLiked={likedSet.has(row.track.id)}
                isReposted={repostedSet?.has(row.track.id) ?? false}
                density={density}
                accentColor={accentColor}
                flatTracks={flatTracks}
                onPlayTrack={onPlayTrack}
                onTogglePlayPause={onTogglePlayPause}
                onToggleLike={onToggleLike}
                onToggleRepost={onToggleRepost}
                onAddToPlaylist={onAddToPlaylist}
                onRemoveFromPlaylist={onRemoveFromPlaylist}
                onAddToQueue={onAddToQueue}
                onOpenArtist={onOpenArtist}
                onOpenTrack={onOpenTrack}
                onContextMenuTrack={handleContextMenuTrack}
              />
            );
          })}
        </div>

        {ctxMenu && ctxTrack && <TrackActionMenu
          track={ctxTrack} x={ctxMenu.x} y={ctxMenu.y} liked={ctxIsLiked} reposted={ctxIsReposted} playing={ctxIsPlaying}
          onClose={() => setCtxMenu(null)}
          onPlay={() => ctxIsActive ? onTogglePlayPause() : onPlayTrack(ctxTrack, flatTracks)}
          onLike={() => onToggleLike(ctxTrack)}
          onRepost={onToggleRepost ? () => onToggleRepost(ctxTrack) : undefined}
          onNext={() => onAddToQueue(ctxTrack, 'next')}
          onQueue={() => onAddToQueue(ctxTrack, 'last')}
          onDislike={onDislike ? () => onDislike(ctxTrack) : undefined}
          onPlaylist={onAddToPlaylist ? () => onAddToPlaylist(ctxTrack) : undefined}
          onRemovePlaylist={onRemoveFromPlaylist ? () => onRemoveFromPlaylist(ctxTrack) : undefined}
          onArtist={onOpenArtist && ctxTrack.user?.id ? () => onOpenArtist(ctxTrack.user.id) : undefined}
          onLyrics={onOpenLyrics ? () => onOpenLyrics(ctxTrack) : undefined}
          onEdit={onEditTrack && myUserId != null && ctxTrack.user?.id === myUserId ? () => onEditTrack(ctxTrack) : undefined}
        />}
      </>
    );
  }
);
