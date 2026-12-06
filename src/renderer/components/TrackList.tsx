import { createPortal } from 'react-dom';
import { openTrackComments } from './CommentsModal';
import { startTrackDrag } from '../utils/trackDrag';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderPlus,
  Heart,
  ThumbsDown,
  ListPlus,
  Music,
  MessageSquare,
  Pause,
  Play,
  Quote,
  Repeat2,
  Trash2,
  User,
} from 'lucide-react';
import type { ScTrack } from '../../shared/types';
import { formatCompactNumber, formatDuration, getHighResArtwork } from '../utils/format';

export interface TrackRowMeta {
  track: ScTrack;
  subtitleRight?: string;
  badgeText?: string;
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
  onAddToQueue: (track: ScTrack) => void;
  onOpenArtist?: (userId: number) => void;
  onOpenLyrics?: (track: ScTrack) => void;
  emptyTitle?: string;
  emptySubtitle?: string;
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
  onAddToQueue: (track: ScTrack) => void;
  onOpenArtist?: (userId: number) => void;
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
    onContextMenuTrack,
  }) => {
    const { track, subtitleRight, badgeText } = row;
    const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
    const compact = density === 'compact';

    const handleRowClick = () => {
      if (isActive) onTogglePlayPause();
      else onPlayTrack(track, flatTracks);
    };

    return (
      <div
        draggable
        onDragStart={(event) => startTrackDrag(event, track)}
        onClick={handleRowClick}
        onContextMenu={(e) => onContextMenuTrack(e, track)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleRowClick();
          }
        }}
        style={
          isActive
            ? {
                backgroundColor: `${accentColor}1a`,
                borderColor: `${accentColor}66`,
              }
            : undefined
        }
        className={`track-row-opt @container group flex items-center gap-3 px-3 ${
          compact ? 'py-1.5' : 'py-2'
        } rounded-xl border transition select-none cursor-pointer ${
          isActive
            ? ''
            : 'bg-white/[0.015] hover:bg-white/[0.05] wc-row-border'
        }`}
      >
        {/* Cover + Play overlay */}
        <div
          className={`relative ${
            compact ? 'w-9 h-9' : 'w-11 h-11'
          } rounded-lg overflow-hidden shrink-0 bg-zinc-800 border border-white/[0.08]`}
        >
          {art ? (
            <img src={art} alt="" className="w-full h-full object-cover" loading="lazy" decoding="async" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Music className="w-4 h-4 text-zinc-500" />
            </div>
          )}
          <div className="absolute inset-0 bg-black/55 flex items-center justify-center transition opacity-0 group-hover:opacity-100">
            {isTrackPlaying ? (
              <Pause className="w-4 h-4 text-white fill-white" />
            ) : (
              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
            )}
          </div>
        </div>

        {/* Title & Artist */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`text-[13px] font-medium min-w-[6ch] truncate ${isActive ? '' : 'text-zinc-100'}`}
              style={isActive ? { color: accentColor } : undefined}
            >
              {track.title}
            </span>
            {badgeText && (
              <span className="min-w-0 max-w-[45%] truncate text-[10px] px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-300">
                {badgeText}
              </span>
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
              <span className="truncate">{track.user?.username || 'Unknown Artist'}</span>
            )}
            {track.user?.verified && <CheckCircle2 className="w-3 h-3 text-sky-400 shrink-0" />}

          </div>
        </div>

        {/* Plays / Timestamp */}
        <div className="hidden @[560px]:flex items-center gap-3 text-[11px] text-zinc-500 tabular-nums shrink-0 mr-1">
          {subtitleRight ? (
            <span className="text-zinc-400">{subtitleRight}</span>
          ) : track.playback_count ? (
            <span title="Прослушивания" className="flex items-center gap-1">
              <Play className="w-3 h-3 text-zinc-500" />
              {formatCompactNumber(track.playback_count)}
            </span>
          ) : null}
        </div>

        {/* Actions: Repost, Like, Playlist, Queue */}
        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
          {onAddToPlaylist && (
            <button
              type="button"
              onClick={() => onAddToPlaylist(track)}
              title="Добавить в плейлист"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.08] opacity-0 group-hover:opacity-100 transition cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          )}

          {onRemoveFromPlaylist && (
            <button
              type="button"
              onClick={() => onRemoveFromPlaylist(track)}
              title="Удалить из этого плейлиста"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onAddToQueue(track)}
            title="Добавить в очередь"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.08] opacity-0 group-hover:opacity-100 transition cursor-pointer"
          >
            <ListPlus className="w-3.5 h-3.5" />
          </button>

          {onToggleRepost && (
            <button
              type="button"
              onClick={() => onToggleRepost(track)}
              title={isReposted ? 'Убрать репост' : 'Сделать репост'}
              className={`h-7 px-2 rounded-lg flex items-center gap-1 text-[11px] tabular-nums transition cursor-pointer ${
                isReposted
                  ? 'text-emerald-400 bg-emerald-500/15 hover:bg-emerald-500/25'
                  : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.07]'
              }`}
            >
              <Repeat2 className="w-3.5 h-3.5" />
              {track.reposts_count !== undefined && track.reposts_count > 0 && (
                <span className="hidden sm:inline">{formatCompactNumber(track.reposts_count)}</span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleLike(track)}
            title={isLiked ? 'Убрать из лайков' : 'Добавить в лайки'}
            style={
              isLiked
                ? {
                    color: accentColor,
                    backgroundColor: `${accentColor}26`,
                  }
                : undefined
            }
            className={`h-7 px-2 rounded-lg flex items-center gap-1 text-[11px] tabular-nums transition cursor-pointer ${
              isLiked ? '' : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.07]'
            }`}
          >
            <Heart
              className="w-3.5 h-3.5"
              style={isLiked ? { fill: accentColor } : undefined}
            />
            {track.likes_count !== undefined && track.likes_count > 0 && (
              <span className="hidden sm:inline">{formatCompactNumber(track.likes_count)}</span>
            )}
          </button>

          <span className="w-11 text-right text-xs text-zinc-400 tabular-nums">
            {formatDuration(track.duration)}
          </span>
        </div>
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
    onOpenLyrics,
    onDislike,
    emptyTitle = 'Треки не найдены',
    emptySubtitle = 'Попробуйте изменить фильтр',
  }) => {
    const flatTracks = useMemo(() => rows.map((r) => r.track), [rows]);
    const [ctxMenu, setCtxMenu] = useState<{ track: ScTrack; x: number; y: number } | null>(null);
    const [copiedId, setCopiedId] = useState<number | null>(null);
    const ctxRef = useRef<HTMLDivElement | null>(null);

    const handleContextMenuTrack = useCallback((e: React.MouseEvent, track: ScTrack) => {
      e.preventDefault();
      e.stopPropagation();
      const menuW = 246;
      const menuH = 440;
      const clampedX = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
      const clampedY = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
      setCtxMenu({ track, x: clampedX, y: clampedY });
    }, []);

    useEffect(() => {
      if (!ctxMenu) return;
      const handleOutside = (e: MouseEvent) => {
        if (ctxRef.current && !ctxRef.current.contains(e.target as Node)) {
          setCtxMenu(null);
        }
      };
      const handleKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setCtxMenu(null);
      };
      const handleScroll = (event: Event) => { if (ctxRef.current?.contains(event.target as Node)) return; setCtxMenu(null); };

      document.addEventListener('mousedown', handleOutside);
      window.addEventListener('keydown', handleKey);
      window.addEventListener('scroll', handleScroll, true);
      window.addEventListener('resize', handleScroll);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        window.removeEventListener('keydown', handleKey);
        window.removeEventListener('scroll', handleScroll, true);
        window.removeEventListener('resize', handleScroll);
      };
    }, [ctxMenu]);

    if (rows.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center rounded-2xl border wc-row-border bg-white/[0.02]">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.05] flex items-center justify-center mb-3">
            <Music className="w-6 h-6 text-zinc-500" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-200">{emptyTitle}</h3>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm">{emptySubtitle}</p>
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
        <div className="space-y-1.5">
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
                onContextMenuTrack={handleContextMenuTrack}
              />
            );
          })}
        </div>

        {/* Right-click track context menu */}
        {ctxMenu && ctxTrack && createPortal(
          <div
            ref={(node) => {
              ctxRef.current = node;
              if (node) {
                const rect = node.getBoundingClientRect();
                node.style.top = `${Math.max(8, Math.min(ctxMenu.y, window.innerHeight - rect.height - 98))}px`;
              }
            }}
            style={{ top: ctxMenu.y, left: ctxMenu.x }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[300] max-h-[calc(100vh-110px)] overflow-y-auto w-[246px] rounded-2xl bg-[#13131d]/96 wc-glass border border-white/15 shadow-2xl p-1.5 select-none"
          >
            {/* Header preview */}
            <div className="px-2.5 py-2 mb-1 border-b border-white/[0.08] flex items-center gap-2.5">
              {getHighResArtwork(ctxTrack.artwork_url, ctxTrack.user?.avatar_url) ? (
                <img
                  src={getHighResArtwork(ctxTrack.artwork_url, ctxTrack.user?.avatar_url)}
                  alt=""
                  className="w-8 h-8 rounded-lg object-cover shrink-0 bg-zinc-800"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
                  <Music className="w-3.5 h-3.5 text-zinc-500" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">{ctxTrack.title}</div>
                <div className="text-[11px] text-zinc-400 truncate">
                  {ctxTrack.user?.username || 'SoundCloud'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setCtxMenu(null);
                if (ctxIsActive) onTogglePlayPause();
                else onPlayTrack(ctxTrack, flatTracks);
              }}
              className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-100 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
            >
              {ctxIsPlaying ? (
                <Pause className="w-3.5 h-3.5" style={{ color: accentColor }} />
              ) : (
                <Play className="w-3.5 h-3.5" style={{ color: accentColor }} />
              )}
              <span>{ctxIsPlaying ? 'Пауза' : 'Воспроизвести'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCtxMenu(null);
                onAddToQueue(ctxTrack);
              }}
              className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5 text-zinc-400" />
              <span>Добавить в очередь</span>
            </button>
            {onDislike && <button type="button" onClick={() => { setCtxMenu(null); onDislike(ctxTrack); }} className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"><ThumbsDown className="w-3.5 h-3.5" />Не предлагать в моей волне</button>}

            <button
              type="button"
              onClick={() => {
                setCtxMenu(null);
                onToggleLike(ctxTrack);
              }}
              className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
            >
              <Heart
                className="w-3.5 h-3.5"
                style={ctxIsLiked ? { color: accentColor, fill: accentColor } : { color: '#a1a1aa' }}
              />
              <span>{ctxIsLiked ? 'Убрать лайк' : 'Лайкнуть трек'}</span>
            </button>

            {onToggleRepost && (
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  onToggleRepost(ctxTrack);
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
              >
                <Repeat2
                  className={`w-3.5 h-3.5 ${ctxIsReposted ? 'text-emerald-400' : 'text-zinc-400'}`}
                />
                <span>{ctxIsReposted ? 'Убрать репост' : 'Сделать репост'}</span>
              </button>
            )}

            {onAddToPlaylist && (
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  onAddToPlaylist(ctxTrack);
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-zinc-400" />
                <span>Добавить в плейлист</span>
              </button>
            )}

            {onRemoveFromPlaylist && (
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  onRemoveFromPlaylist(ctxTrack);
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs text-rose-300 hover:bg-rose-500/15 flex items-center gap-2.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Удалить из плейлиста</span>
              </button>
            )}

            {ctxTrack.user?.id && onOpenArtist && (
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  onOpenArtist(ctxTrack.user.id);
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-zinc-400" />
                <span>Открыть артиста</span>
              </button>
            )}

            <button type="button" onClick={() => { setCtxMenu(null); openTrackComments([ctxTrack]); }} className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"><MessageSquare className="w-3.5 h-3.5 text-zinc-400" /><span>Комментарии</span></button>
            {onOpenLyrics && (
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null);
                  onOpenLyrics(ctxTrack);
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
              >
                <Quote className="w-3.5 h-3.5 text-zinc-400" />
                <span>Текст песни / описание</span>
              </button>
            )}

            {ctxTrack.permalink_url && (
              <>
                <div className="my-1 border-t border-white/[0.08]" />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(ctxTrack.permalink_url);
                    setCopiedId(ctxTrack.id);
                    setTimeout(() => {
                      setCopiedId(null);
                      setCtxMenu(null);
                    }, 350);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
                >
                  {copiedId === ctxTrack.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                  <span>{copiedId === ctxTrack.id ? 'Ссылка скопирована' : 'Копировать ссылку'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCtxMenu(null);
                    window.open(ctxTrack.permalink_url, '_blank');
                  }}
                  className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-300 hover:bg-white/[0.09] flex items-center gap-2.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Открыть в SoundCloud</span>
                </button>
              </>
            )}
          </div>, document.body
        )}
      </>
    );
  }
);
