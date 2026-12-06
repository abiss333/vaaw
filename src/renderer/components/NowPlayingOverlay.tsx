import { playerBackground } from '../utils/playerBackground';
import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FolderPlus,
  Heart,
  ThumbsDown,
  ListPlus,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  Quote,
  Repeat,
  Repeat1,
  Repeat2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import type { ScTrack, ScWaveformData } from '../../shared/types';
import { buildFallbackPalette, type ArtworkPalette } from '../utils/color';
import { formatCompactNumber, formatDuration, getHighResArtwork } from '../utils/format';
import type { RepeatMode } from './PlayerBar';
import { VolumeSlider } from './VolumeSlider';
import { WaveformBar } from './WaveformBar';

interface NowPlayingOverlayProps {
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
  eqEnabled: boolean;
  accentColor: string;
  coverPalette?: ArtworkPalette | null;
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
  onOpenEqualizer: () => void;
  onOpenArtist?: (userId: number) => void;
  onOpenLyrics?: () => void;
  onEnterMiniPlayer?: () => void;
}

export const NowPlayingOverlay: React.FC<NowPlayingOverlayProps> = memo(({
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
  eqEnabled,
  accentColor,
  coverPalette,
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
  onOpenEqualizer,
  onOpenArtist,
  onOpenLyrics,
  onEnterMiniPlayer,
}) => {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);
  const [copiedLink, setCopiedLink] = useState(false);
  const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
  const effectiveDuration = durationMs > 0 ? durationMs : track.duration || 0;

  const palette = useMemo(
    () => coverPalette || buildFallbackPalette(accentColor),
    [coverPalette, accentColor]
  );

  const miniIconBtnStyle: React.CSSProperties = {
    background: `linear-gradient(145deg, rgba(255,255,255,0.11), rgba(255,255,255,0.035)), radial-gradient(circle at 25% 25%, ${palette.glow.replace('0.52', '0.24')}, transparent 75%)`,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    boxShadow: '0 2px 10px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.12)',
  };

  const playBtnStyle: React.CSSProperties = {
    background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})`,
    borderColor: `${palette.highlight}88`,
    boxShadow: `0 4px 16px ${palette.glow}, 0 14px 38px -10px ${palette.secondary}88, inset 0 1px 1px rgba(255,255,255,0.4)`,
  };

  const activePillStyle: React.CSSProperties = {
    background: `linear-gradient(135deg, ${palette.primary}4d, ${palette.secondary}4d)`,
    borderColor: `${palette.highlight}88`,
    color: '#ffffff',
    boxShadow: `0 0 16px ${palette.glow.replace('0.52', '0.32')}`,
  };

  return (
    <div
      style={{
        background: '#0b0c11',
      }}
      className="fixed top-12 inset-x-0 bottom-0 z-[70] flex flex-col overflow-hidden transition-colors duration-700"
    >
      {/* Analytic gradients have no raster/filter boundaries at any window size. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{
        background: playerBackground(palette),
      }} />

      {/* Top header */}
      <div className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-black/20 backdrop-blur-md">
        <div className="text-xs font-medium uppercase tracking-widest text-zinc-300/80">
          Сейчас играет
        </div>
        <div className="flex items-center gap-2">
          {onEnterMiniPlayer && (
            <button
              type="button"
              onClick={onEnterMiniPlayer}
              title="Режим мини-плеера"
              className="h-8 w-8 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-zinc-200 flex items-center justify-center transition cursor-pointer"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
            Свернуть
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex-1 flex flex-col lg:flex-row items-center justify-center gap-10 px-8 py-6 max-w-5xl w-full mx-auto min-h-0 overflow-y-auto">
        {/* Big Glowing Artwork */}
        <div
          style={{
            boxShadow: `0 24px 64px ${palette.glow.replace('0.52', '0.45')}, 0 0 0 1px rgba(255,255,255,0.16)`,
          }}
          className="w-64 h-64 sm:w-80 sm:h-80 rounded-3xl overflow-hidden bg-zinc-900 shrink-0 transition-shadow duration-700"
        >
          {art ? (
            <img src={art} alt={track.title} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Music className="w-16 h-16 text-zinc-600" />
            </div>
          )}
        </div>

        {/* Info + Gradient Waveform + Compact Mini Icon Controls */}
        <div className="flex-1 w-full min-w-0 space-y-5">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-white leading-tight">
              {track.title}
            </h2>
            {track.user?.id && onOpenArtist ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenArtist(track.user.id);
                }}
                className="text-base text-zinc-200/90 hover:text-white hover:underline mt-1 cursor-pointer"
              >
                {track.user?.username}
              </button>
            ) : (
              <p className="text-base text-zinc-200/90 mt-1">{track.user?.username}</p>
            )}

            <div className="flex flex-wrap items-center gap-4 mt-2.5 text-xs text-zinc-300/75 tabular-nums">
              {track.playback_count ? (
                <span>{formatCompactNumber(track.playback_count)} прослушиваний</span>
              ) : null}
              {track.likes_count ? (
                <span>{formatCompactNumber(track.likes_count)} лайков</span>
              ) : null}
              {track.reposts_count ? (
                <span>{formatCompactNumber(track.reposts_count)} репостов</span>
              ) : null}
            </div>
          </div>

          {/* Gradient Waveform */}
          <div className="space-y-2">
            <WaveformBar
              waveform={waveform}
              currentMs={currentMs}
              durationMs={effectiveDuration}
              bufferedRatio={bufferedRatio}
              accentColor={palette.primary}
              gradientColors={[palette.primary, palette.secondary, palette.highlight]}
              height={78}
              mirrored
              onSeek={onSeek}
            />
            <div className="flex items-center justify-between text-xs text-zinc-300/80 tabular-nums">
              <span>{formatDuration(currentMs)}</span>
              <span>{formatDuration(effectiveDuration)}</span>
            </div>
          </div>

          {/* Transport + Mini Icons for ALL Track Actions + Volume Mixer */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-4">
              {/* Primary Transport Controls */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onToggleShuffle}
                  title="Случайный порядок"
                  style={shuffle ? activePillStyle : miniIconBtnStyle}
                  className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:scale-105 transition cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onPrev}
                  title="Предыдущий трек"
                  style={miniIconBtnStyle}
                  className="w-10 h-10 rounded-full border flex items-center justify-center text-white hover:scale-105 transition cursor-pointer"
                >
                  <SkipBack className="w-4.5 h-4.5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onTogglePlay}
                  title={isPlaying ? 'Пауза' : 'Воспроизвести'}
                  style={playBtnStyle}
                  className="w-13 h-13 rounded-full border hover:brightness-110 hover:scale-105 flex items-center justify-center text-white active:scale-95 transition cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-white" />
                  ) : (
                    <Play className="w-6 h-6 fill-white ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={onNext}
                  title="Следующий трек"
                  style={miniIconBtnStyle}
                  className="w-10 h-10 rounded-full border flex items-center justify-center text-white hover:scale-105 transition cursor-pointer"
                >
                  <SkipForward className="w-4.5 h-4.5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={onCycleRepeat}
                  title={`Повтор: ${
                    repeat === 'off' ? 'выкл.' : repeat === 'all' ? 'все треки' : 'один трек'
                  }`}
                  style={repeat !== 'off' ? activePillStyle : miniIconBtnStyle}
                  className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:scale-105 transition cursor-pointer"
                >
                  {repeat === 'one' ? (
                    <Repeat1 className="w-4 h-4" />
                  ) : (
                    <Repeat className="w-4 h-4" />
                  )}
                </button>
              </div>

              {/* Sleek Cover-Gradient Volume Mixer */}
              <VolumeSlider
                volume={volume}
                isMuted={volume === 0}
                accentColor={accentColor}
                palette={palette}
                widthClassName="w-28"
                showPercent
                onChange={onVolumeChange}
                onToggleMute={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
              />
            </div>

            {/* Row of sleek mini icons for all track actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={onDislike} aria-label="Не предлагать в моей волне" title="Не предлагать в моей волне" style={miniIconBtnStyle} className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-rose-300 cursor-pointer"><ThumbsDown className="w-4 h-4" /></button>
              <button
                type="button"
                onClick={onToggleLike}
                title={isLiked ? 'Убрать лайк' : 'Лайкнуть трек'}
                style={isLiked ? activePillStyle : miniIconBtnStyle}
                className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-white hover:scale-105 transition cursor-pointer"
              >
                <Heart
                  className="w-4 h-4"
                  style={isLiked ? { fill: palette.highlight, color: palette.highlight } : undefined}
                />
              </button>

              <button
                type="button"
                onClick={onToggleRepost}
                title={isReposted ? 'Убрать репост' : 'Сделать репост'}
                style={
                  isReposted
                    ? {
                        background: 'rgba(16, 185, 129, 0.24)',
                        borderColor: 'rgba(52, 211, 153, 0.6)',
                        color: '#6ee7b7',
                      }
                    : miniIconBtnStyle
                }
                className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-white hover:scale-105 transition cursor-pointer"
              >
                <Repeat2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onAddToPlaylist}
                title="Добавить в плейлист"
                style={miniIconBtnStyle}
                className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-white hover:scale-105 transition cursor-pointer"
              >
                <FolderPlus className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onAddToQueue}
                title="Добавить в очередь"
                style={miniIconBtnStyle}
                className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-white hover:scale-105 transition cursor-pointer"
              >
                <ListPlus className="w-4 h-4" />
              </button>

              {onOpenLyrics && (
                <button
                  type="button"
                  onClick={onOpenLyrics}
                  title="Текст песни / описание"
                  style={miniIconBtnStyle}
                  className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-white hover:scale-105 transition cursor-pointer"
                >
                  <Quote className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onOpenEqualizer}
                title={eqEnabled ? 'Эквалайзер (включён)' : 'Эквалайзер'}
                style={eqEnabled ? activePillStyle : miniIconBtnStyle}
                className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-white hover:scale-105 transition cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>

              {track.permalink_url && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(track.permalink_url);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 1500);
                    }}
                    title="Копировать ссылку на трек"
                    style={miniIconBtnStyle}
                    className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-white hover:scale-105 transition cursor-pointer"
                  >
                    {copiedLink ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => window.open(track.permalink_url, '_blank')}
                    title="Открыть в SoundCloud"
                    style={miniIconBtnStyle}
                    className="w-9 h-9 rounded-full border flex items-center justify-center text-zinc-200 hover:text-white hover:scale-105 transition cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
