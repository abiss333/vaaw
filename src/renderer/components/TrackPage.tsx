import React from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  ListPlus,
  MessageSquare,
  Music,
  Pause,
  Play,
  Repeat2,
} from 'lucide-react';
import type { DriftuneBridge, ScTrack } from '../../shared/types';
import { isSafeExternalUrl } from '../../shared/externalUrl';
import { isTrustedSoundCloudUrl } from '../../shared/soundcloudUrl';
import { parseTagList, pickReleaseDate } from '../../shared/track';
import { formatCompactNumber, formatDuration, getHighResArtwork } from '../utils/format';
import { formatDate } from '../../i18n/intl';
import { ArtworkImage } from './ArtworkImage';
import { PopHeart } from './PopHeart';
import { TrackComments } from './TrackComments';
import { Tooltip } from './Tooltip';
import { t } from '../../i18n';

export interface TrackPageProps {
  track: ScTrack | null;
  /** true, пока свежие данные трека не приехали (и если трек не закэширован). */
  loading: boolean;
  currentTrackId?: number;
  isPlaying: boolean;
  likedSet: Set<number>;
  repostedSet: Set<number>;
  accentColor?: string;
  bridge: DriftuneBridge;
  onPlayTrack: (track: ScTrack) => void;
  onTogglePlayPause: () => void;
  onToggleLike: (track: ScTrack) => void;
  onToggleRepost: (track: ScTrack) => void;
  onAddToQueue: (track: ScTrack) => void;
  onOpenArtist: (userId: number) => void;
  onBack: () => void;
}

/**
 * Внутриприложенная страница трека (как на SoundCloud): обложка, артист,
 * дата релиза, лайк/репост/воспроизведение, описание, жанр и теги, счётчики,
 * комментарии с отправкой. Открывается кликом по названию в списках и по карточке в переписке.
 */
export const TrackPage: React.FC<TrackPageProps> = ({
  track,
  loading,
  currentTrackId,
  isPlaying,
  likedSet,
  repostedSet,
  accentColor = '#ff5500',
  bridge,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
  onToggleRepost,
  onAddToQueue,
  onOpenArtist,
  onBack,
}) => {
  if (!track) {
    if (loading) {
      return (
        <div className="mx-auto max-w-4xl space-y-5" data-track-page aria-busy="true">
          <div className="rounded-3xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_6%,var(--bg-elevated))] p-6 flex flex-col sm:flex-row gap-6">
            <div className="w-40 h-40 sm:w-52 sm:h-52 rounded-2xl bg-white/[0.06] animate-pulse shrink-0" />
            <div className="flex-1 space-y-3 py-2">
              <div className="h-7 w-3/4 rounded bg-white/[0.07] animate-pulse" />
              <div className="h-4 w-1/3 rounded bg-white/[0.06] animate-pulse" />
              <div className="h-4 w-1/2 rounded bg-white/[0.05] animate-pulse" />
            </div>
          </div>
        </div>
      );
    }
    // Понятное пустое состояние: трек удалён, скрыт или API его не отдаёт.
    return (
      <div className="mx-auto max-w-4xl" data-track-page>
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center rounded-3xl border border-white/[0.05] bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)]">
          <div className="w-12 h-12 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] flex items-center justify-center mb-3">
            <Music className="w-6 h-6 text-[color:var(--text-muted)]" />
          </div>
          <h1 className="text-sm font-semibold text-zinc-200">{t('main.trackNotFoundTitle')}</h1>
          <p className="text-xs text-[color:var(--text-muted)] mt-1 max-w-sm">
            {t('main.trackNotFoundSubtitle')}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 h-9 px-5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_26%,transparent)] border border-white/10 text-xs font-semibold text-white transition cursor-pointer"
          >
            {t('main.trackBack')}
          </button>
        </div>
      </div>
    );
  }

  const artwork = getHighResArtwork(track.artwork_url, track.user?.avatar_url, 500);
  const releaseDate = pickReleaseDate(track);
  const tags = parseTagList(track.tag_list);
  const description = track.description?.trim() || '';
  const isLiked = likedSet.has(track.id);
  const isReposted = repostedSet.has(track.id);
  const isCurrent = currentTrackId === track.id;
  const isCurrentPlaying = isCurrent && isPlaying;
  const permalink = track.permalink_url;
  const canOpenExternal =
    typeof permalink === 'string' && isSafeExternalUrl(permalink) && isTrustedSoundCloudUrl(permalink);
  const isVerified = Boolean(track.user?.verified);

  return (
    <div className="mx-auto max-w-4xl space-y-5" data-track-page>
      {/* Шапка: обложка + данные трека + действия */}
      <div className="rounded-3xl border border-white/10 overflow-hidden bg-[color-mix(in_srgb,var(--wc-accent)_8%,var(--bg-elevated))]">
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row gap-6">
          <div className="w-40 h-40 sm:w-52 sm:h-52 rounded-2xl overflow-hidden shrink-0 border border-white/10 bg-zinc-800 shadow-2xl">
            {artwork ? (
              <ArtworkImage
                src={artwork}
                alt={track.title}
                fallbackText={track.title}
                loading="eager"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Music className="w-10 h-10 text-[color:var(--text-muted)]" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 flex flex-col">
            <h1 className="text-2xl sm:text-3xl font-bold text-white leading-tight break-words">
              {track.title}
            </h1>

            {track.user?.id ? (
              <button
                type="button"
                onClick={() => onOpenArtist(track.user.id)}
                className="mt-2 inline-flex items-center gap-1.5 self-start text-sm text-zinc-300 hover:text-white hover:underline cursor-pointer"
              >
                <span className="truncate">{track.user.username}</span>
                {isVerified && <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />}
              </button>
            ) : (
              <p className="mt-2 text-sm text-zinc-400">{track.user?.username || 'SoundCloud'}</p>
            )}

            {releaseDate && (
              <div className="mt-2 flex items-center gap-2 text-xs text-[color:var(--text-muted)]">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t('main.trackReleaseDate')}:{' '}
                  <b className="font-medium text-zinc-300">
                    {formatDate(releaseDate, { dateStyle: 'long' })}
                  </b>
                </span>
              </div>
            )}

            {/* Счётчики */}
            <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-zinc-400 tabular-nums">
              {typeof track.playback_count === 'number' && (
                <Tooltip label={t('library.trackListenCountTooltip')}>
                  <span className="flex items-center gap-1">
                    <Play className="w-3 h-3 text-[color:var(--text-muted)]" />
                    {formatCompactNumber(track.playback_count)}
                  </span>
                </Tooltip>
              )}
              {typeof track.likes_count === 'number' && (
                <span className="flex items-center gap-1">
                  <PopHeart size={12} liked={false} aria-hidden className="w-3 h-3 text-[color:var(--text-muted)]" />
                  {formatCompactNumber(track.likes_count)}
                </span>
              )}
              {typeof track.reposts_count === 'number' && (
                <span className="flex items-center gap-1">
                  <Repeat2 className="w-3.5 h-3.5 text-[color:var(--text-muted)]" />
                  {formatCompactNumber(track.reposts_count)}
                </span>
              )}
              {typeof track.comment_count === 'number' && (
                <span className="flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5 text-[color:var(--text-muted)]" />
                  {formatCompactNumber(track.comment_count)}
                </span>
              )}
              {track.duration ? (
                <span className="text-[color:var(--text-muted)]">{formatDuration(track.duration)}</span>
              ) : null}
            </div>

            {/* Действия */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={isCurrent ? onTogglePlayPause : () => onPlayTrack(track)}
                aria-label={isCurrentPlaying ? t('library.trackPauseAria', { title: track.title }) : t('library.trackListenAria', { title: track.title })}
                className="h-11 px-5 rounded-2xl wc-accent-btn text-sm font-semibold flex items-center gap-2 transition cursor-pointer"
              >
                {isCurrentPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                {t('library.playTrack')}
              </button>

              <Tooltip label={isLiked ? t('library.unlikeTrack') : t('library.likeTrack')}>
                <button
                  type="button"
                  aria-label={isLiked ? t('library.unlikeTrack') : t('library.likeTrack')}
                  aria-pressed={isLiked}
                  data-track-like={isLiked || undefined}
                  onClick={() => onToggleLike(track)}
                  className="h-11 w-11 rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] transition cursor-pointer flex items-center justify-center"
                >
                  <PopHeart
                    size={18}
                    liked={isLiked}
                    likedFill={accentColor}
                    className={isLiked ? 'text-[color:var(--wc-accent)]' : 'text-zinc-200'}
                  />
                </button>
              </Tooltip>

              <Tooltip label={isReposted ? t('library.unrepostTrack') : t('library.repostTrack')}>
                <button
                  type="button"
                  aria-label={isReposted ? t('library.unrepostTrack') : t('library.repostTrack')}
                  aria-pressed={isReposted}
                  onClick={() => onToggleRepost(track)}
                  className={`h-11 w-11 rounded-2xl border border-white/10 transition cursor-pointer flex items-center justify-center ${
                    isReposted
                      ? 'bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] text-[color:var(--wc-accent)]'
                      : 'bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)]'
                  }`}
                >
                  <Repeat2 className="w-5 h-5" />
                </button>
              </Tooltip>

              <Tooltip label={t('player.nowPlayingAddToQueueAria')}>
                <button
                  type="button"
                  aria-label={t('player.nowPlayingAddToQueueAria')}
                  onClick={() => onAddToQueue(track)}
                  className="h-11 w-11 rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] transition cursor-pointer flex items-center justify-center text-zinc-200"
                >
                  <ListPlus className="w-5 h-5" />
                </button>
              </Tooltip>

              {canOpenExternal && (
                <Tooltip label={t('main.trackOpenOnSoundCloud')}>
                  <button
                    type="button"
                    aria-label={t('main.trackOpenOnSoundCloud')}
                    onClick={() => window.open(permalink, '_blank', 'noopener,noreferrer')}
                    className="h-11 px-4 rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] transition cursor-pointer flex items-center gap-2 text-xs font-medium text-zinc-200"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span className="hidden sm:inline">{t('main.trackOpenOnSoundCloud')}</span>
                  </button>
                </Tooltip>
              )}
            </div>
          </div>
        </div>

        {/* Жанр и теги */}
        {(track.genre || tags.length > 0) && (
          <div className="px-5 sm:px-6 pb-5 flex flex-wrap items-center gap-2">
            {track.genre && (
              <span className="text-[11px] px-2.5 py-1 rounded-full border wc-accent-border wc-accent-pill font-medium">
                {track.genre}
              </span>
            )}
            {tags.map((tag) => (
              <span
                key={tag}
                className="text-[11px] px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.04] text-zinc-300"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Описание */}
      {description && (
        <section className="rounded-3xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)] p-5">
          <h2 className="text-sm font-semibold text-zinc-100">{t('main.trackAbout')}</h2>
          <p className="mt-2 text-sm text-zinc-300 whitespace-pre-wrap break-words leading-relaxed">
            {description}
          </p>
        </section>
      )}

      {/* Комментарии */}
      <TrackComments bridge={bridge} trackId={track.id} />
    </div>
  );
};
