import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FolderPlus,
  ListMusic,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Repeat2,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  ThumbsDown,
  Volume2,
} from 'lucide-react';
import type { ScTrack, ScWaveformData, TrackLyricsResult } from '../../shared/types';
import { formatCompactNumber, formatDuration, getHighResArtwork } from '../utils/format';
import type { RepeatMode } from './PlayerBar';
import type { WaveformStyle } from '../../shared/customization';
import { WaveformBar } from './WaveformBar';
import { findActiveLyricsLineIndex } from '../../shared/lyrics';
import { clampLyricsOffsetMs, loadLyricsOffsetMs, saveLyricsOffsetMs } from '../utils/lyricsOffset';
import { LyricsOffsetControls } from './LyricsOffsetControls';
import { ArtworkImage } from './ArtworkImage';
import { PopHeart } from './PopHeart';
import { useTrackMenu } from './TrackMenuProvider';
import { t } from '../../i18n';

export interface ImmersiveNowPlayingProps {
  track: ScTrack;
  waveform: ScWaveformData | null;
  isPlaying: boolean;
  currentMs: number;
  durationMs: number;
  bufferedRatio: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isLiked: boolean;
  isReposted: boolean;
  accentColor: string;
  /** Стиль волны из настроек оформления — волна в большом плеере такая же, как в нижнем. */
  waveformStyle?: WaveformStyle;
  lyrics?: TrackLyricsResult | null;
  lyricsLoading?: boolean;
  showLyrics?: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (ms: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onDislike: () => void;
  onToggleLike: () => void;
  onToggleRepost: () => void;
  onAddToPlaylist: () => void;
  onAddToQueue: () => void;
  onOpenArtist?: (userId: number) => void;
}

const initials = (title: string): string => {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const pick = (i: number) => (words[i]?.[0] ?? '').toUpperCase();
  return (pick(0) + pick(1)) || (title[0] ?? '?').toUpperCase();
};

export const ImmersiveNowPlaying: React.FC<ImmersiveNowPlayingProps> = memo(({
  track,
  waveform,
  isPlaying,
  currentMs,
  durationMs,
  bufferedRatio,
  volume,
  shuffle,
  repeat,
  isLiked,
  isReposted,
  accentColor,
  waveformStyle = 'mirrored',
  lyrics = null,
  lyricsLoading = false,
  showLyrics = true,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onCycleRepeat,
  onDislike,
  onToggleLike,
  onToggleRepost,
  onAddToPlaylist,
  onAddToQueue,
  onOpenArtist,
}) => {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);

  const [copied, setCopied] = useState(false);
  const trackMenu = useTrackMenu();
  const lyricsRef = useRef<HTMLDivElement | null>(null);
  const [lyricsOffsetMs, setLyricsOffsetMs] = useState(() => loadLyricsOffsetMs(track.id));
  useEffect(() => {
    setLyricsOffsetMs(loadLyricsOffsetMs(track.id));
  }, [track.id]);
  const handleLyricsOffsetChange = (nextMs: number) => {
    const clamped = clampLyricsOffsetMs(nextMs);
    setLyricsOffsetMs(clamped);
    saveLyricsOffsetMs(track.id, clamped);
  };

  const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
  const effectiveDuration = durationMs > 0 ? durationMs : track.duration || 0;
  const progress = effectiveDuration > 0 ? Math.min(1, currentMs / effectiveDuration) : 0;

  const lyricLines = useMemo(() => {
    if (lyrics?.syncedLines && lyrics.syncedLines.length > 0) {
      return lyrics.syncedLines.map((l) => l.text);
    }
    if (lyrics?.plainLyrics) {
      return lyrics.plainLyrics.split('\n');
    }
    return [] as string[];
  }, [lyrics]);

  const playbackMs = currentMs + lyricsOffsetMs;
  const activeLine = useMemo(() => {
    if (lyrics?.syncedLines && lyrics.syncedLines.length > 0) {
      return findActiveLyricsLineIndex(lyrics.syncedLines, playbackMs);
    }
    if (lyricLines.length > 1) return Math.min(lyricLines.length - 1, Math.floor(progress * lyricLines.length));
    return -1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lyrics, lyricLines.length, playbackMs, progress]);

  useEffect(() => {
    if (activeLine < 0) return;
    const node = lyricsRef.current?.querySelector(`[data-line="${activeLine}"]`);
    node?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeLine]);

  const copyLink = async () => {
    try {
      await navigator.clipboard?.writeText(track.permalink_url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* буфер недоступен — молча игнорируем */
    }
  };

  const repeatIcon = repeat === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />;
  const lyricSource = lyrics?.source === 'lrclib' ? 'LRCLIB' : lyrics?.source === 'description' ? (lyrics.estimatedSync ? t('player.nowPlayingLyricSourceEstimated') : t('player.nowPlayingLyricSourceDescription')) : lyricLines.length ? t('player.nowPlayingLyricSourceText') : t('player.nowPlayingLyricSourceNone');

  return (
    <div
      data-testid="immersive-now-playing"
      onContextMenu={trackMenu ? (event) => trackMenu.openTrackMenu(event, track) : undefined}
      className="wc-anim-now-playing fixed top-12 inset-x-0 bottom-0 z-[70] text-zinc-100 flex overflow-hidden select-none"
      style={{ backgroundColor: 'var(--bg-base)' }}
    >
      {/* ===== Левая колонка: артворк + мета + контролы ===== */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-5 px-6 lg:px-10 xl:px-14 py-6 overflow-y-auto">
        <div className="w-full max-w-4xl 2xl:max-w-5xl mx-auto flex flex-col gap-5">
        <div className="flex items-center gap-8 xl:gap-12 2xl:gap-14">
          {/* Артворк: клик по обложке сворачивает полноэкранный плеер */}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('player.nowPlayingCollapseAria')}
            className="shrink-0 rounded-[28px] transition-transform duration-300 hover:scale-[1.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 cursor-pointer"
          >
            {art ? (
              <ArtworkImage
                src={art}
                alt={t('player.nowPlayingCollapseAlt', { title: track.title })}
                fallbackText={track.title}
                className="w-48 sm:w-60 xl:w-80 2xl:w-[22rem] aspect-square rounded-[28px] border border-white/[0.08] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]"
              />
            ) : (
              <div className="w-48 sm:w-60 xl:w-80 2xl:w-[22rem] aspect-square rounded-[28px] border border-white/[0.08] flex items-center justify-center text-6xl xl:text-8xl font-black tracking-tight text-white/85 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]"
                   style={{ background: `linear-gradient(155deg, color-mix(in srgb, ${accentColor} 75%, #14b8a6) 0%, color-mix(in srgb, ${accentColor} 55%, #312e81) 100%)` }}>
                {initials(track.title)}
              </div>
            )}
          </button>

          {/* Мета */}
          <div className="min-w-0 max-w-2xl">
            <h1 className="text-4xl sm:text-5xl xl:text-6xl 2xl:text-7xl font-extrabold leading-[1.06] tracking-tight text-white">
              {track.title}
            </h1>
            <div className="mt-4 flex items-center gap-2">
              {onOpenArtist && track.user?.id ? (
                <button type="button" onClick={() => onOpenArtist(track.user!.id)} className="text-xl xl:text-2xl 2xl:text-3xl text-zinc-400 hover:text-zinc-100 hover:underline underline-offset-4 decoration-zinc-700 transition cursor-pointer">
                  {track.user?.username || 'Unknown Artist'}
                </button>
              ) : (
                <span className="text-xl xl:text-2xl 2xl:text-3xl text-zinc-400">{track.user?.username || 'Unknown Artist'}</span>
              )}
            </div>
            <p className="mt-4 text-sm xl:text-base 2xl:text-lg text-[color:var(--text-muted)] tabular-nums">
              {track.playback_count !== undefined && `${formatCompactNumber(track.playback_count)} ${t('player.nowPlayingListensWord')}`}
              {track.likes_count !== undefined && ` · ${formatCompactNumber(track.likes_count)} ${t('player.nowPlayingLikesWord')}`}
              {track.reposts_count !== undefined && ` · ${formatCompactNumber(track.reposts_count)} ${t('player.nowPlayingRepostsWord')}`}
            </p>
          </div>
        </div>

        {/* Волноформа */}
        <div className="w-full max-w-3xl 2xl:max-w-4xl mx-auto">
          <WaveformBar
            waveform={waveform}
            currentMs={currentMs}
            durationMs={effectiveDuration}
            bufferedRatio={bufferedRatio}
            accentColor={accentColor}
            height={64}
            variant={waveformStyle}
            mirrored={waveformStyle !== 'classic'}
            onSeek={onSeek}
          />
          <div className="mt-1 flex items-center justify-between text-[11px] text-[color:var(--text-muted)] tabular-nums">
            <span>{formatDuration(currentMs)}</span>
            <span>{formatDuration(effectiveDuration)}</span>
          </div>
        </div>

        {/* Транспорт + громкость в одной строке, как на макете */}
        <div className="flex items-center justify-center gap-6">
          <div className="flex items-center gap-5">
            <button type="button" onClick={onToggleShuffle} aria-label={t('library.shuffle')} aria-pressed={shuffle}
                    className={`transition cursor-pointer ${shuffle ? '' : 'text-[color:var(--text-muted)] hover:text-zinc-300'}`}
                    style={shuffle ? { color: accentColor } : undefined}>
              <Shuffle className="w-5 h-5" />
            </button>
            <button type="button" onClick={onPrev} aria-label={t('shared.shortcutPrevious')} className="text-zinc-300 hover:text-white transition cursor-pointer">
              <SkipBack className="w-6 h-6 fill-current" />
            </button>
            <button type="button" onClick={onTogglePlay} aria-label={isPlaying ? t('library.wavePause') : t('player.nowPlayingListenAction')}
                    className="w-16 h-16 rounded-full bg-white text-black flex items-center justify-center shadow-[0_10px_30px_rgba(255,255,255,0.18)] hover:scale-105 transition cursor-pointer">
              {isPlaying ? <Pause className="w-7 h-7 fill-black" /> : <Play className="w-7 h-7 fill-black ml-1" />}
            </button>
            <button type="button" onClick={onNext} aria-label={t('shared.shortcutNext')} className="text-zinc-300 hover:text-white transition cursor-pointer">
              <SkipForward className="w-6 h-6 fill-current" />
            </button>
            <button type="button" onClick={onCycleRepeat} aria-label={t('player.nowPlayingRepeatModeAria')}
                    className={`transition cursor-pointer ${repeat !== 'off' ? '' : 'text-[color:var(--text-muted)] hover:text-zinc-300'}`}
                    style={repeat !== 'off' ? { color: accentColor } : undefined}>
              {repeatIcon}
            </button>
          </div>
          <div className="flex items-center gap-3">
            <Volume2 className="w-4 h-4 text-[color:var(--text-muted)]" />
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
              aria-label={t('player.nowPlayingVolumeAria')}
              className="w-24 xl:w-32 cursor-pointer"
              style={{ accentColor }}
            />
            <span className="text-[11px] text-[color:var(--text-muted)] tabular-nums w-8">{Math.round(volume * 100)}%</span>
          </div>
        </div>

        {/* Действия */}
        <div className="flex justify-center">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button type="button" onClick={onToggleLike} aria-pressed={isLiked}
                  className="h-10 pl-4 pr-5 rounded-full inline-flex items-center gap-2 text-[13px] font-semibold border transition cursor-pointer"
                  style={isLiked
                    ? { borderColor: `color-mix(in srgb, ${accentColor} 55%, transparent)`, color: accentColor, background: `color-mix(in srgb, ${accentColor} 14%, transparent)` }
                    : { borderColor: 'rgba(255,255,255,0.09)', color: '#d4d4d8', background: 'rgba(255,255,255,0.03)' }}>
            <PopHeart size={16} liked={isLiked} likedFill={accentColor} className="w-4 h-4" />
            {isLiked ? t('player.nowPlayingInLikes') : t('player.nowPlayingLikeAction')}
          </button>
          <button type="button" onClick={onToggleRepost} aria-pressed={isReposted}
                  className="h-10 px-5 rounded-full inline-flex items-center gap-2 text-[13px] font-semibold border transition cursor-pointer"
                  style={isReposted
                    ? { borderColor: 'color-mix(in srgb, var(--wc-success) 50%, transparent)', color: 'var(--wc-success)', background: 'color-mix(in srgb, var(--wc-success) 12%, transparent)' }
                    : { borderColor: 'rgba(255,255,255,0.09)', color: '#d4d4d8', background: 'rgba(255,255,255,0.03)' }}>
            <Repeat2 className="w-4 h-4" />
            {t('profile.badgeRepost')}
          </button>
          <button type="button" onClick={onAddToPlaylist}
                  className="h-10 px-5 rounded-full inline-flex items-center gap-2 text-[13px] font-semibold wc-pill wc-pill--chip transition cursor-pointer">
            <FolderPlus className="w-4 h-4" />
            {t('player.nowPlayingToPlaylist')}
          </button>
          <button type="button" onClick={onDislike}
                  className="h-10 px-5 rounded-full inline-flex items-center gap-2 text-[13px] font-semibold wc-pill wc-pill--chip transition cursor-pointer">
            <ThumbsDown className="w-4 h-4" />
            {t('player.nowPlayingDislike')}
          </button>

          <span aria-hidden="true" className="w-px h-6 bg-white/[0.09] mx-1" />

          <button type="button" onClick={onAddToQueue} aria-label={t('player.nowPlayingAddToQueueAria')} title={t('player.nowPlayingAddToQueueAria')}
                  className="wc-pill wc-pill--chip wc-icon-pill w-10 h-10 rounded-full inline-flex items-center justify-center text-zinc-300 transition cursor-pointer">
            <ListMusic className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => void copyLink()} aria-label={t('player.nowPlayingCopyLinkAria')} title={t('player.nowPlayingCopyLinkShortTitle')}
                  className="wc-pill wc-pill--chip wc-icon-pill w-10 h-10 rounded-full inline-flex items-center justify-center text-zinc-300 transition cursor-pointer">
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
          </button>
          </div>
        </div>
        </div>
      </div>

      {/* ===== Правая колонка: текст песни ===== */}
      {showLyrics && (
        <aside className="hidden lg:flex w-[400px] xl:w-[440px] shrink-0 py-6 pr-6 xl:pr-8">
          <div className="flex-1 min-h-0 rounded-[28px] border border-white/[0.07] bg-[var(--bg-elevated)] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-[color:var(--text-muted)]">{t('player.nowPlayingLyricsSection')}</span>
              <div className="flex items-center gap-3">
                {lyrics?.syncedLines && lyrics.syncedLines.length > 0 && (
                  <LyricsOffsetControls offsetMs={lyricsOffsetMs} onChange={handleLyricsOffsetChange} />
                )}
                <span className="text-[10px] tracking-[0.14em] uppercase text-[color:var(--text-muted)]">{lyricSource}</span>
              </div>
            </div>
            <div
              ref={lyricsRef}
              className="flex-1 min-h-0 overflow-y-auto px-6 pb-8 pt-2 space-y-5 [mask-image:linear-gradient(to_bottom,transparent,black_7%,black_88%,transparent)]"
            >
              {lyricsLoading ? (
                <div className="space-y-5 pt-6">
                  {[82, 62, 91, 70, 55].map((w, i) => (
                    <div key={i} className="h-5 rounded bg-white/[0.05] animate-pulse" style={{ width: `${w}%` }} />
                  ))}
                </div>
              ) : lyricLines.length > 0 ? (
                lyricLines.map((line, i) => {
                  const state = activeLine < 0 ? 'future' : i < activeLine ? 'past' : i === activeLine ? 'active' : 'future';
                  return (
                    <p
                      key={i}
                      data-line={i}
                      className={
                        state === 'active'
                          ? 'text-2xl font-extrabold leading-snug text-white'
                          : state === 'past'
                            ? 'text-xl font-semibold leading-snug text-[color:var(--text-muted)]'
                            : 'text-xl font-semibold leading-snug text-[color:var(--text-muted)]'
                      }
                    >
                      {line.trim() ? line : ' '}
                    </p>
                  );
                })
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center gap-3 pt-10">
                  <Music className="w-8 h-8 text-zinc-700" />
                  <p className="text-sm font-semibold text-[color:var(--text-muted)]">{t('player.nowPlayingLyricsNotFound')}</p>
                  <p className="text-[11px] text-[color:var(--text-muted)] max-w-[240px]">{t('player.nowPlayingLyricsHint')}</p>
                </div>
              )}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
});

ImmersiveNowPlaying.displayName = 'ImmersiveNowPlaying';
