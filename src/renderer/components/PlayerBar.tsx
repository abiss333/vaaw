import React, { memo } from 'react';
import {
  FolderPlus,
  Heart,
  ThumbsDown,
  ListOrdered,
  Maximize2,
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
import type { WaveformStyle } from '../../shared/customization';
import type { ScTrack, ScWaveformData } from '../../shared/types';
import type { ArtworkPalette } from '../utils/color';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { VolumeSlider } from './VolumeSlider';
import { WaveformBar } from './WaveformBar';

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerBarProps {
  track: ScTrack | null;
  waveform: ScWaveformData | null;
  isPlaying: boolean;
  isLoadingStream: boolean;
  currentMs: number;
  durationMs: number;
  bufferedRatio: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isLiked: boolean;
  isReposted: boolean;
  eqEnabled: boolean;
  queueCount: number;
  showQueue: boolean;
  accentColor: string;
  coverPalette?: ArtworkPalette | null;
  waveformStyle?: WaveformStyle;
  bypassBadge?: string | null;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (ms: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute?: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onDislike?: () => void;
  onToggleLike: () => void;
  onToggleRepost: () => void;
  onAddToPlaylist: () => void;
  onOpenArtist?: (userId: number) => void;
  onOpenEqualizer: () => void;
  onToggleQueue: () => void;
  onOpenNowPlaying: () => void;
  onEnterMiniPlayer: () => void;
  onOpenLyrics?: () => void;
}

export const PlayerBar: React.FC<PlayerBarProps> = memo(
  ({
    track,
    waveform,
    isPlaying,
    isLoadingStream,
    currentMs,
    durationMs,
    bufferedRatio,
    volume,
    shuffle,
    repeat,
    isLiked,
    isReposted,
    eqEnabled,
    showQueue,
    accentColor,
    coverPalette,
    waveformStyle = 'mirrored',
    bypassBadge,
    onTogglePlay,
    onNext,
    onPrev,
    onSeek,
    onVolumeChange,
    onToggleMute,
    onToggleShuffle,
    onCycleRepeat,
    onDislike,
    onToggleLike,
    onToggleRepost,
    onAddToPlaylist,
    onOpenArtist,
    onOpenEqualizer,
    onToggleQueue,
    onOpenNowPlaying,
    onEnterMiniPlayer,
    onOpenLyrics,
  }) => {
    const art = track ? getHighResArtwork(track.artwork_url, track.user?.avatar_url) : '';
    const effectiveDuration = durationMs > 0 ? durationMs : track?.duration || 0;

    return (
      <footer className="app-playerbar h-[92px] shrink-0 border-t border-white/[0.08] bg-[color-mix(in_srgb,var(--wc-accent)_10%,#0b0b10)]/92 wc-glass px-4 flex items-center justify-center z-30 select-none">
        {/* Centered unified cluster: cover + title, transport controls + waveform, and volume/tools */}
        <div className="w-full max-w-[1200px] mx-auto flex items-center justify-center gap-4 lg:gap-6">
          {/* Active Track Info (pulled toward center) */}
          <div className="player-track w-[250px] lg:w-[330px] shrink-0 flex items-center gap-2.5 min-w-0">
            {track ? (
              <>
                <button
                  type="button"
                  onClick={onOpenNowPlaying}
                  className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-zinc-800 border border-white/15 group cursor-pointer shadow-lg"
                  title="Развернуть экран воспроизведения"
                >
                  {art ? (
                    <img src={art} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Music className="w-5 h-5 text-zinc-500" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                    <Maximize2 className="w-4 h-4 text-white" />
                  </div>
                </button>

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={onOpenNowPlaying}
                    className="block w-full text-left text-[13px] font-semibold text-white truncate hover:underline cursor-pointer"
                  >
                    {track.title}
                  </button>
                  {track.user?.id && onOpenArtist ? (
                    <button
                      type="button"
                      onClick={() => onOpenArtist(track.user.id)}
                      className="text-xs text-zinc-400 hover:text-white hover:underline truncate mt-0.5 block max-w-full text-left cursor-pointer"
                    >
                      {track.user?.username}
                    </button>
                  ) : (
                    <div className="text-xs text-zinc-400 truncate mt-0.5">
                      {track.user?.username}
                    </div>
                  )}
                  {bypassBadge && (
                    <div
                      title={bypassBadge}
                      className="text-[10px] text-emerald-300/90 truncate mt-0.5"
                    >
                      ● {bypassBadge}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={onToggleLike}
                    style={isLiked ? { color: accentColor } : undefined}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                      isLiked
                        ? 'hover:bg-[color-mix(in_srgb,var(--wc-accent)_18%,transparent)]'
                        : 'text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)]'
                    }`}
                    title={isLiked ? 'Убрать лайк' : 'Поставить лайк'}
                  >
                    <Heart
                      className="w-4 h-4"
                      style={isLiked ? { fill: accentColor } : undefined}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={onToggleRepost}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                      isReposted
                        ? 'text-emerald-400 hover:bg-emerald-500/15'
                        : 'text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)]'
                    }`}
                    title={isReposted ? 'Убрать репост' : 'Сделать репост'}
                  >
                    <Repeat2 className="w-4 h-4" />
                  </button>

                  {onDislike && <button type="button" onClick={onDislike} title="Не предлагать в моей волне" aria-label="Не предлагать в моей волне" className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-rose-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] cursor-pointer"><ThumbsDown className="w-4 h-4" /></button>}

                  <button
                    type="button"
                    onClick={onAddToPlaylist}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] transition cursor-pointer"
                    title="Добавить в плейлист"
                  >
                    <FolderPlus className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3 text-zinc-500">
                <div className="w-12 h-12 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] border border-white/[0.08] flex items-center justify-center">
                  <Music className="w-5 h-5 text-zinc-600" />
                </div>
                <div>
                  <div className="text-xs font-medium text-zinc-400">Ничего не играет</div>
                  <div className="text-[11px] text-zinc-600">Выберите трек</div>
                </div>
              </div>
            )}
          </div>

          {/* Center: Controls + SoundCloud Waveform */}
          <div className="player-transport flex-1 max-w-[440px] flex flex-col items-center gap-1 min-w-[260px]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleShuffle}
                title="Перемешать"
                style={shuffle ? { color: accentColor, borderColor: `${accentColor}66` } : undefined}
                className={`w-7 h-7 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer ${
                  shuffle ? '' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                disabled={!track}
                title="Предыдущий трек"
                className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={!track || isLoadingStream}
                title={isPlaying ? 'Пауза' : 'Воспроизвести'}
                style={{ backgroundColor: accentColor }}
                className="w-9 h-9 rounded-full wc-media-play-btn hover:brightness-110 disabled:opacity-40 text-white flex items-center justify-center active:scale-95 cursor-pointer"
              >
                {isLoadingStream ? (
                  <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-white" />
                ) : (
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                disabled={!track}
                title="Следующий трек"
                className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                title={`Повтор: ${repeat === 'off' ? 'выкл' : repeat === 'all' ? 'плейлист' : 'один трек'}`}
                style={repeat !== 'off' ? { color: accentColor, borderColor: `${accentColor}66` } : undefined}
                className={`w-7 h-7 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer ${
                  repeat !== 'off' ? '' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {repeat === 'one' ? (
                  <Repeat1 className="w-3.5 h-3.5" />
                ) : (
                  <Repeat className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* Waveform Row */}
            <div className="w-full flex items-center gap-2">
              <span className="w-10 text-right text-[11px] text-zinc-400 tabular-nums shrink-0">
                {formatDuration(currentMs)}
              </span>
              <div className="flex-1 min-w-0">
                <WaveformBar
                  waveform={waveform}
                  currentMs={currentMs}
                  durationMs={effectiveDuration}
                  bufferedRatio={bufferedRatio}
                  accentColor={accentColor}
                  height={34}
                  mirrored={waveformStyle !== 'classic'}
                  variant={waveformStyle}
                  onSeek={onSeek}
                />
              </div>
              <span className="w-10 text-left text-[11px] text-zinc-400 tabular-nums shrink-0">
                {formatDuration(effectiveDuration)}
              </span>
            </div>
          </div>

          {/* Right cluster (pulled toward center): Volume, Lyrics, Mini-player, Equalizer, Queue */}
          <div className="player-tools shrink-0 flex items-center gap-2">
            <VolumeSlider
              volume={volume}
              isMuted={volume === 0}
              accentColor={accentColor}
              palette={coverPalette}
              widthClassName="w-24"
              compact
              onChange={onVolumeChange}
              onToggleMute={onToggleMute ?? (() => onVolumeChange(volume > 0 ? 0 : 0.85))}
            />

            {onOpenLyrics && (
              <button
                type="button"
                onClick={onOpenLyrics}
                disabled={!track}
                title="Текст песни / описание"
                className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white disabled:opacity-35 flex items-center justify-center cursor-pointer"
              >
                <Quote className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onEnterMiniPlayer}
              title="Режим мини-плеера"
              className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onOpenEqualizer}
              title={eqEnabled ? 'Эквалайзер (включён)' : 'Эквалайзер'}
              style={
                eqEnabled
                  ? {
                      borderColor: `${accentColor}77`,
                      color: accentColor,
                    }
                  : undefined
              }
              className={`h-8 w-8 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer ${
                eqEnabled ? '' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleQueue}
              title="Очередь воспроизведения"
              style={
                showQueue
                  ? {
                      borderColor: `${accentColor}77`,
                      color: accentColor,
                    }
                  : undefined
              }
              className={`h-8 px-2.5 rounded-lg wc-media-btn text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                showQueue ? '' : 'text-zinc-300 hover:text-white'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </footer>
    );
  }
);
