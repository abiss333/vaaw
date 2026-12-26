import React from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  ListPlus,
  MessageSquare,
  Music,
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
import { PageHero } from './PageHero';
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
          <div className="glass rounded-[var(--radius-panel)] p-6 flex flex-col sm:flex-row gap-6">
            <div className="w-[10.5rem] h-[10.5rem] rounded-[var(--radius-panel)] bg-white/[0.06] animate-pulse shrink-0" />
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
        <div className="glass flex flex-col items-center justify-center py-20 px-6 text-center rounded-[var(--radius-panel)]">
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

  const artwork = getHighResArtwork(track.artwork_url, 500);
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
      {/* Шапка: обложка + данные трека + действия (PageHero, этап 3) */}
      <PageHero
        cover={(
          <div className="w-[10.5rem] h-[10.5rem] rounded-[var(--radius-panel)] overflow-hidden shrink-0 border border-white/10 bg-zinc-800 shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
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
                <Music className="w-12 h-12 text-[color:var(--text-muted)]" />
              </div>
            )}
          </div>
        )}
        kicker={(
          track.user?.id ? (
            <button
              type="button"
              onClick={() => onOpenArtist(track.user.id)}
              className="inline-flex items-center gap-1.5 hover:text-white hover:underline cursor-pointer"
            >
              <span className="truncate">{track.user.username}</span>
              {isVerified && <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />}
            </button>
          ) : (
            track.user?.username || 'SoundCloud'
          )
        )}
        title={track.title}
        meta={(
          <>
            {releaseDate && (
              <div className="flex items-center gap-2 text-xs text-[color:var(--text-muted)]">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t('main.trackReleaseDate')}:{' '}
                  <b className="font-medium text-zinc-300">
                    {formatDate(releaseDate, { dateStyle: 'long' })}
                  </b>
                </span>
              </div>
            )}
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
          </>
        )}
        onPlayAll={isCurrent ? onTogglePlayPause : () => onPlayTrack(track)}
        playing={isCurrentPlaying}
        playAllLabel={t('library.playTrack')}
        playAllAriaLabel={isCurrentPlaying ? t('library.trackPauseAria', { title: track.title }) : t('library.trackListenAria', { title: track.title })}
      >
        <Tooltip label={isLiked ? t('library.unlikeTrack') : t('library.likeTrack')}>
          <button
            type="button"
            aria-label={isLiked ? t('library.unlikeTrack') : t('library.likeTrack')}
            aria-pressed={isLiked}
            data-track-like={isLiked || undefined}
            onClick={() => onToggleLike(track)}
            style={isLiked ? { backgroundColor: `color-mix(in srgb, ${accentColor} 22%, transparent)`, color: 'var(--wc-accent)' } : undefined}
            className="glass h-[2.75rem] w-[2.75rem] rounded-full flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer"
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
            style={isReposted ? { backgroundColor: `color-mix(in srgb, ${accentColor} 22%, transparent)`, color: 'var(--wc-accent)' } : undefined}
            className="glass h-[2.75rem] w-[2.75rem] rounded-full flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer"
          >
            <Repeat2 className="w-5 h-5" />
          </button>
        </Tooltip>

        <Tooltip label={t('player.nowPlayingAddToQueueAria')}>
          <button
            type="button"
            aria-label={t('player.nowPlayingAddToQueueAria')}
            onClick={() => onAddToQueue(track)}
            className="glass h-[2.75rem] w-[2.75rem] rounded-full flex items-center justify-center text-zinc-200 hover:text-white transition cursor-pointer"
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
              className="glass h-[2.75rem] px-4 rounded-full flex items-center gap-2 text-xs font-medium text-zinc-200 hover:text-white transition cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="hidden sm:inline">{t('main.trackOpenOnSoundCloud')}</span>
            </button>
          </Tooltip>
        )}
      </PageHero>

      {/* Жанр и теги */}
      {(track.genre || tags.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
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
      {/* Описание */}
      {description && (
        <section className="glass rounded-[var(--radius-panel)] p-5">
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
