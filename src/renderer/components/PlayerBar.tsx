import React, { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPanel } from '../utils/viewportAnchor';
import {
  FolderPlus,
  ThumbsDown,
  ListOrdered,
  Maximize2,
  Moon,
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
} from 'lucide-react';
import type { WaveformStyle } from '../../shared/customization';
import type { ScTrack, ScWaveformData } from '../../shared/types';
import type { ArtworkPalette } from '../utils/color';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { SLEEP_TIMER_MINUTES, formatSleepRemaining, type SleepTimerSetting } from '../../shared/sleepTimer';
import { VolumeSlider } from './VolumeSlider';
import { Tooltip } from './Tooltip';
import { PopHeart } from './PopHeart';
import { WaveformBar } from './WaveformBar';
import { t } from '../../i18n';
import { ArtworkImage } from './ArtworkImage';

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
  queueCount: number;
  showQueue: boolean;
  accentColor: string;
  coverPalette?: ArtworkPalette | null;
  waveformStyle?: WaveformStyle;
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
  onToggleQueue: () => void;
  onOpenNowPlaying: () => void;
  onEnterMiniPlayer: () => void;
  onOpenLyrics?: () => void;
  /** Пустое состояние: показать кнопку «Включить мою волну» вместо заглушки. */
  onStartMyWave?: () => void;
  /** Таймер сна: выбранное значение и оставшееся время (для минутного режима). */
  sleepSetting?: SleepTimerSetting;
  sleepRemainingMs?: number | null;
  onSetSleepTimer?: (setting: SleepTimerSetting) => void;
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
    showQueue,
    accentColor,
    coverPalette,
    waveformStyle = 'mirrored',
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
    onToggleQueue,
    onOpenNowPlaying,
    onEnterMiniPlayer,
    onOpenLyrics,
    onStartMyWave,
    sleepSetting = null,
    sleepRemainingMs = null,
    onSetSleepTimer,
  }) => {
    const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const sleepButtonRef = useRef<HTMLButtonElement | null>(null);
  // Тултип с названием трека — только когда текст реально обрезан (этап 4).
  const titleRef = useRef<HTMLButtonElement | null>(null);
  const [titleTruncated, setTitleTruncated] = useState(false);
  useEffect(() => {
    const check = () => {
      const el = titleRef.current;
      setTitleTruncated(!!el && el.scrollWidth > el.clientWidth);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [track?.title]);
  // Esc закрывает меню таймера сна
  useEffect(() => {
    if (!sleepMenuOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setSleepMenuOpen(false);
        sleepButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [sleepMenuOpen]);
  // Единый viewport-anchor механизм (блок F): меню над кнопкой, всегда целиком в окне.
  const sleepAnchor = useAnchoredPanel(sleepButtonRef, sleepMenuOpen, { preferred: 'above', align: 'end', offset: 8 });
  const toggleSleepMenu = () => {
    setSleepMenuOpen((v) => !v);
  };
    const art = track ? getHighResArtwork(track.artwork_url, 300) : '';
    const effectiveDuration = durationMs > 0 ? durationMs : track?.duration || 0;
    const trackTitleButton = (
      <button
        ref={titleRef}
        type="button"
        onClick={onOpenNowPlaying}
        className="block w-full text-left text-[13px] font-semibold text-white truncate hover:underline cursor-pointer"
      >
        {track?.title}
      </button>
    );

    return (
      <footer data-tooltip-anchor-top="" className="app-playerbar glass h-[var(--player-height)] shrink-0 mx-[var(--shell-gap)] mb-[var(--shell-gap)] rounded-[var(--radius-panel)] px-[var(--app-inline-pad)] flex items-center justify-center z-30 select-none">
        {/* Сетка капсулы: трек / транспорт+волна / громкость и кнопки (этап 1) */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 lg:gap-6 w-full min-w-0">
          {/* Active Track Info (pulled toward center) */}
          <div className="player-track justify-self-start flex items-center gap-2 min-w-0">
            {track ? (
              <>
                <Tooltip label={t('player.expandPlayerTitle')}><button aria-label={t('player.expandPlayerTitle')}
                  type="button"
                  onClick={onOpenNowPlaying}
                  className="relative w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-zinc-800 border border-white/15 group cursor-pointer shadow-lg"
                 
                >
                  {art ? (
                    <ArtworkImage src={art} alt="" fallbackText={track?.title || t('player.trackFallback')} className="w-full h-full" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Music className="w-5 h-5 text-[color:var(--text-muted)]" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                    <Maximize2 className="w-4 h-4 text-white" />
                  </div>
                </button></Tooltip>

                <div className="min-w-0 flex-1">
                  {titleTruncated ? (
                    <Tooltip label={track.title} className="w-full min-w-0">{trackTitleButton}</Tooltip>
                  ) : (
                    trackTitleButton
                  )}
                  {track.user?.id && onOpenArtist ? (
                    <button
                      type="button"
                      onClick={() => onOpenArtist(track.user.id)}
                      className="text-xs text-zinc-400 hover:text-white hover:underline truncate mt-0.5 block max-w-full text-left cursor-pointer"
                    >
                      {track.user?.username}
                    </button>
                  ) : (
                    <Tooltip label={track.user?.username} className="w-full min-w-0"><div className="text-xs text-zinc-400 truncate mt-0.5">
                      {track.user?.username}
                    </div></Tooltip>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Tooltip label={isLiked ? t('library.unlikeTrack') : t('library.likeTrack')}><button aria-label={isLiked ? t('library.unlikeTrack') : t('library.likeTrack')}
                    type="button"
                    onClick={onToggleLike}
                    style={isLiked ? { color: accentColor } : undefined}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                      isLiked
                        ? 'hover:bg-[color-mix(in_srgb,var(--wc-accent)_18%,transparent)]'
                        : 'text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)]'
                    }`}
                   
                  >
                    <PopHeart
                      size={16}
                      liked={isLiked}
                      likedFill={accentColor}
                      className="w-4 h-4"
                    />
                  </button></Tooltip>

                  <Tooltip label={isReposted ? t('library.unrepostTrack') : t('library.repostTrack')}><button aria-label={isReposted ? t('library.unrepostTrack') : t('library.repostTrack')}
                    type="button"
                    onClick={onToggleRepost}
                    className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer ${
                      isReposted
                        ? 'text-emerald-400 hover:bg-emerald-500/15'
                        : 'text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)]'
                    }`}
                   
                  >
                    <Repeat2 className="w-4 h-4" />
                  </button></Tooltip>

                  {onDislike && <Tooltip label={t('library.waveDislike')}><button type="button" onClick={onDislike} aria-label={t('library.waveDislike')} className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-rose-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] cursor-pointer"><ThumbsDown className="w-4 h-4" /></button></Tooltip>}

                  <Tooltip label={t('library.addToPlaylist')}><button aria-label={t('library.addToPlaylist')}
                    type="button"
                    onClick={onAddToPlaylist}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] transition cursor-pointer"
                   
                  >
                    <FolderPlus className="w-4 h-4" />
                  </button></Tooltip>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={onStartMyWave}
                disabled={!onStartMyWave}
                className="group flex items-center gap-2 h-14 pl-2 pr-3 rounded-2xl hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] transition disabled:opacity-60 cursor-pointer text-left min-w-0 max-w-full overflow-hidden"
              >
                <div
                  className="w-11 h-11 rounded-xl border border-[color-mix(in_srgb,var(--wc-accent)_40%,transparent)] flex items-center justify-center shrink-0"
                  style={{ background: `color-mix(in srgb, ${accentColor} 16%, transparent)` }}
                >
                  <Play className="w-5 h-5 ml-0.5" style={{ color: accentColor, fill: accentColor }} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 group-hover:text-white truncate">{t('library.startWave')}</div>
                  <div className="text-[11px] text-[color:var(--text-muted)] truncate">{t('library.startWaveSub')}</div>
                </div>
              </button>
            )}
          </div>

          {/* Center: Controls + SoundCloud Waveform */}
          <div className="player-transport min-w-0 w-[min(440px,36vw)] flex flex-col items-center justify-center gap-1">
            <div className="flex h-9 items-center gap-3">
              <Tooltip label={t('library.shuffle')}><button aria-label={t('library.shuffle')}
                type="button"
                onClick={onToggleShuffle}
               
                style={shuffle ? { color: accentColor, borderColor: `${accentColor}66` } : undefined}
                className={`w-8 h-8 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer ${
                  shuffle ? '' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Shuffle className="w-4 h-4" />
              </button></Tooltip>

              <Tooltip label={t('shared.shortcutPrevious')}><button aria-label={t('shared.shortcutPrevious')}
                type="button"
                onClick={onPrev}
                disabled={!track}
               
                className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <SkipBack className="w-[1.125rem] h-[1.125rem] fill-current" />
              </button></Tooltip>

              <Tooltip label={isPlaying ? t('library.wavePause') : t('library.playTrack')}><button aria-label={isPlaying ? t('library.wavePause') : t('library.playTrack')}
                type="button"
                onClick={onTogglePlay}
                disabled={!track || isLoadingStream}
               
                style={{ backgroundColor: accentColor, color: 'var(--on-accent)' }}
                className="w-9 h-9 rounded-full wc-media-play-btn hover:brightness-110 disabled:opacity-40 flex items-center justify-center active:scale-95 cursor-pointer"
              >
                {isLoadingStream ? (
                  <div className="w-4 h-4 border-2 border-current opacity-40 border-t-current rounded-full animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button></Tooltip>

              <Tooltip label={t('shared.shortcutNext')}><button aria-label={t('shared.shortcutNext')}
                type="button"
                onClick={onNext}
                disabled={!track}
               
                className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <SkipForward className="w-[1.125rem] h-[1.125rem] fill-current" />
              </button></Tooltip>

              <Tooltip label={t('player.repeatTitle', { mode: repeat === 'off' ? t('player.repeatOff') : repeat === 'all' ? t('player.repeatAll') : t('player.repeatOne') })}><button aria-label={t('player.repeatTitle', { mode: repeat === 'off' ? t('player.repeatOff') : repeat === 'all' ? t('player.repeatAll') : t('player.repeatOne') })}
                type="button"
                onClick={onCycleRepeat}
               
                style={repeat !== 'off' ? { color: accentColor, borderColor: `${accentColor}66` } : undefined}
                className={`w-8 h-8 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer ${
                  repeat !== 'off' ? '' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {repeat === 'one' ? (
                  <Repeat1 className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
              </button></Tooltip>
            </div>

            {/* Waveform Row */}
            <div className="flex h-4 w-full items-center gap-2">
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
                  height={16}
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

          {/* Right cluster (pulled toward center): Volume, Lyrics, Mini-player, Queue */}
          <div className="player-tools justify-self-end min-w-0 flex items-center gap-1.5">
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
              <Tooltip label={t('player.lyricsTooltipTitle')} align="end">
                <button
                  type="button"
                  onClick={onOpenLyrics}
                  disabled={!track}
                  aria-label={t('player.lyricsTooltipAria')}
                  className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white disabled:opacity-35 flex items-center justify-center cursor-pointer"
                >
                  <Quote className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
            )}

            <Tooltip label={t('player.miniPlayerTooltip')} align="end">
              <button
                type="button"
                onClick={onEnterMiniPlayer}
                aria-label={t('player.miniPlayerTooltip')}
                className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <PictureInPicture2 className="w-3.5 h-3.5" />
              </button>
            </Tooltip>

            {onSetSleepTimer && (
              <div className="relative">
                <Tooltip label={sleepSetting === null ? t('player.sleepTimerPlain') : sleepSetting === 'track' ? t('player.sleepTimerTrackTitle') : t('player.sleepTimerMinutes', { minutes: sleepSetting })}><button
                  type="button"
                  ref={sleepButtonRef}
                  onClick={toggleSleepMenu}
                 
                  aria-label={t('player.sleepTimerPlain')}
                  aria-expanded={sleepMenuOpen}
                  style={
                    sleepSetting !== null
                      ? { borderColor: `${accentColor}77`, color: accentColor }
                      : undefined
                  }
                  className={`h-8 ${sleepSetting !== null && sleepRemainingMs != null ? 'px-2' : 'w-8'} rounded-lg wc-media-btn flex items-center gap-1.5 justify-center cursor-pointer ${
                    sleepSetting !== null ? '' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" fill={sleepSetting !== null ? accentColor : 'none'} />
                  {sleepSetting !== null && typeof sleepSetting === 'number' && sleepRemainingMs != null && (
                    <span className="text-[10px] font-semibold tabular-nums leading-none">
                      {formatSleepRemaining(sleepRemainingMs)}
                    </span>
                  )}
                  {sleepSetting === 'track' && (
                    <span className="text-[10px] font-semibold leading-none">{t('player.sleepTrackSuffix')}</span>
                  )}
                </button></Tooltip>
                {sleepMenuOpen && (
                  <>
                    <button
                      type="button"
                      aria-label={t('player.sleepTimerCloseAria')}
                      className="fixed inset-0 z-40 cursor-default"
                      onClick={() => setSleepMenuOpen(false)}
                    />
                    {createPortal(<div ref={sleepAnchor.panelRef} className="wc-anim-menu fixed z-50 w-56 max-w-[calc(100vw-16px)] rounded-2xl border border-white/12 bg-[#15151d] shadow-2xl p-1.5 space-y-0.5 max-h-[70vh] overflow-y-auto" style={sleepAnchor.style}>
                      <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-[color:var(--text-muted)]">{t('player.sleepTimerPlain')}</div>
                      {SLEEP_TIMER_MINUTES.map((minutes) => (
                        <button
                          key={minutes}
                          type="button"
                          onClick={() => { onSetSleepTimer(minutes); setSleepMenuOpen(false); }}
                          className={`w-full h-9 px-3 rounded-xl text-left text-xs flex items-center justify-between cursor-pointer transition ${
                            sleepSetting === minutes ? 'bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] text-white' : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                          }`}
                        >
                          {t('player.sleepInMinutes', { minutes })}
                          {sleepSetting === minutes && <span className="text-[10px] text-[color:var(--text-muted)]">{t('player.sleepEnabled')}</span>}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => { onSetSleepTimer('track'); setSleepMenuOpen(false); }}
                        className={`w-full h-9 px-3 rounded-xl text-left text-xs flex items-center justify-between cursor-pointer transition ${
                          sleepSetting === 'track' ? 'bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] text-white' : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        {t('player.sleepAfterTrack')}
                        {sleepSetting === 'track' && <span className="text-[10px] text-[color:var(--text-muted)]">{t('player.sleepEnabled')}</span>}
                      </button>
                      {sleepSetting !== null && (
                        <button
                          type="button"
                          onClick={() => { onSetSleepTimer(null); setSleepMenuOpen(false); }}
                          className="w-full h-9 px-3 rounded-xl text-left text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer transition border-t border-white/[0.06]"
                        >
                          {t('player.sleepTurnOff')}
                        </button>
                      )}
                    </div>, document.body)}
                  </>
                )}
              </div>
            )}

            <Tooltip label={t('player.queueTooltip')} align="end">
            <button
              type="button"
              onClick={onToggleQueue}
              aria-label={t('player.queueTooltip')}
              aria-pressed={showQueue}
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
            </Tooltip>
          </div>
        </div>
      </footer>
    );
  }
);
