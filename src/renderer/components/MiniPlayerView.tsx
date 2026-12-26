import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPanel } from '../utils/viewportAnchor';
import {
  Heart,
  Loader2,
  Maximize2,
  Minus,
  MoreHorizontal,
  Music,
  Pause,
  Pin,
  PinOff,
  Play,
  Quote,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import type { ScTrack, TrackLyricsResult, WindowBounds } from '../../shared/types';
import { buildFallbackPalette, type ArtworkPalette } from '../utils/color';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { VolumeSlider } from './VolumeSlider';
import { ArtworkImage } from './ArtworkImage';
import { AppLogo } from './AppLogo';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

interface MiniPlayerViewProps {
  track: ScTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  isLiked: boolean;
  shuffle: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  accentColor: string;
  coverPalette?: ArtworkPalette | null;
  alwaysOnTop: boolean;
  lyricsData?: TrackLyricsResult | null;
  lyricsLoading?: boolean;
  onRequestLyrics?: () => void;
  onToggleAlwaysOnTop: () => void;
  onExitMiniPlayer: () => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleShuffle: () => void;
  onToggleLike: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
  onWindowControl: (action: 'minimize' | 'close') => void;
  onGetWindowBounds?: () => Promise<WindowBounds | null>;
  onResizeMiniWindow?: (bounds: WindowBounds) => Promise<void>;
  isElectron: boolean;
}

type CornerDir = 'nw' | 'ne' | 'sw' | 'se';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export const MiniPlayerView: React.FC<MiniPlayerViewProps> = ({
  track,
  isPlaying,
  isLoading,
  isLiked,
  shuffle,
  currentTime,
  duration,
  volume,
  isMuted,
  accentColor,
  coverPalette,
  alwaysOnTop,
  lyricsData,
  lyricsLoading,
  onRequestLyrics,
  onToggleAlwaysOnTop,
  onExitMiniPlayer,
  onTogglePlayPause,
  onPrev,
  onNext,
  onToggleShuffle,
  onToggleLike,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onWindowControl,
  onGetWindowBounds,
  onResizeMiniWindow,
  isElectron,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 420,
    height: 204,
  });
  const [hoverSeek, setHoverSeek] = useState<number | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [topHover, setTopHover] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const miniMenuAnchor = useAnchoredPanel(menuRef, menuOpen, { preferred: 'below', align: 'end', offset: 8 });

  const cover = track ? getHighResArtwork(track.artwork_url) : '';
  const effectiveDur = duration > 0 ? duration : (track?.duration || 0) / 1000;
  const pct = effectiveDur > 0 ? Math.min(100, (currentTime / effectiveDur) * 100) : 0;

  const palette = useMemo(
    () => coverPalette || buildFallbackPalette(accentColor),
    [coverPalette, accentColor]
  );

  // Measure container size continuously so artwork & buttons scale without clipping
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const update = () => {
      setSize({
        width: el.clientWidth || 420,
        height: el.clientHeight || 204,
      });
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => update());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Close top context menu on outside click / Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const insidePanel = Boolean(miniMenuAnchor.panelRef.current?.contains(target));
      if (menuRef.current && !menuRef.current.contains(target) && !insidePanel) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (showLyrics && track && onRequestLyrics) {
      onRequestLyrics();
    }
  }, [track?.id, showLyrics]);

  const isExpandedCard = size.height >= 252;
  const scaleFactor = clamp(
    Math.min(size.width / 420, size.height / (isExpandedCard ? 360 : 204)),
    0.85,
    1.85
  );

  // Reserve explicit top drag + title + controls + volume + seekbar height so cover never clips
  const coverSize = isExpandedCard
    ? clamp(Math.floor(Math.min(size.width - 56, size.height - 216)), 68, 320)
    : clamp(Math.floor(Math.min(size.height - 114, size.width * 0.24)), 48, 120);

  const btnSize = clamp(Math.round(28 * scaleFactor), 28, 42);
  const playBtnSize = clamp(Math.round(36 * scaleFactor), 34, 52);
  const iconSize = clamp(Math.round(14 * scaleFactor), 13, 20);
  const playIconSize = clamp(Math.round(16 * scaleFactor), 15, 22);
  const titlePx = clamp(Math.round(16 * (0.95 + (scaleFactor - 0.9) * 0.45)), 15, 23);
  const artistPx = clamp(Math.round(13 * (0.95 + (scaleFactor - 0.9) * 0.4)), 12, 18);

  // Corner-only window resize handler (Electron mainWindow via IPC)
  const startCornerResize = (corner: CornerDir, downEvt: React.PointerEvent) => {
    downEvt.preventDefault();
    downEvt.stopPropagation();
    const startScreenX = downEvt.screenX;
    const startScreenY = downEvt.screenY;

    void (async () => {
      const startBounds = (await onGetWindowBounds?.()) || {
        x: 0,
        y: 0,
        width: size.width,
        height: size.height,
      };

      let rafPending = false;
      let latestBounds: WindowBounds | null = null;

      const onMove = (moveEvt: PointerEvent) => {
        const dx = moveEvt.screenX - startScreenX;
        const dy = moveEvt.screenY - startScreenY;

        let { x, y, width, height } = startBounds;
        const minW = 340;
        const maxW = 920;
        const minH = 164;
        const maxH = 760;

        if (corner === 'se' || corner === 'ne') {
          width = clamp(startBounds.width + dx, minW, maxW);
        } else {
          const nextW = clamp(startBounds.width - dx, minW, maxW);
          x = startBounds.x + (startBounds.width - nextW);
          width = nextW;
        }

        if (corner === 'se' || corner === 'sw') {
          height = clamp(startBounds.height + dy, minH, maxH);
        } else {
          const nextH = clamp(startBounds.height - dy, minH, maxH);
          y = startBounds.y + (startBounds.height - nextH);
          height = nextH;
        }

        latestBounds = { x, y, width, height };
        if (!rafPending) {
          rafPending = true;
          requestAnimationFrame(() => {
            rafPending = false;
            if (latestBounds && onResizeMiniWindow) {
              void onResizeMiniWindow(latestBounds);
            }
          });
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    })();
  };

  const seekFromClientX = (clientX: number, rect: DOMRect) => {
    if (!effectiveDur || rect.width <= 0) return;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    onSeek(ratio * effectiveDur);
  };

  const activeSyncIndex = useMemo(() => {
    const lines = lyricsData?.syncedLines;
    if (!lines || lines.length === 0) return -1;
    const ms = currentTime * 1000;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeMs <= ms + 250) idx = i;
      else break;
    }
    return idx;
  }, [lyricsData?.syncedLines, currentTime]);

  const mediaBtnStyle: React.CSSProperties = {
    width: btnSize,
    height: btnSize,
    background: `linear-gradient(145deg, rgba(255,255,255,0.11), rgba(255,255,255,0.04)), radial-gradient(circle at 25% 25%, ${palette.glow.replace('0.52', '0.26')}, transparent 75%)`,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    boxShadow: '0 2px 10px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.12)',
  };

  const playBtnStyle: React.CSSProperties = {
    width: playBtnSize,
    height: playBtnSize,
    background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})`,
    borderColor: `${palette.highlight}88`,
    boxShadow: `0 3px 10px ${palette.glow}, 0 9px 28px -8px ${palette.secondary}88, inset 0 1px 1px rgba(255,255,255,0.4)`,
  };

  const headerVisible = topHover || menuOpen;

  return (
    <div
      ref={rootRef}
      style={{
        background: `linear-gradient(145deg, ${palette.backdrop} 0%, #090910 56%, ${palette.backdrop} 100%)`,
      }}
      className="mini-surface mini-modern relative h-screen w-screen text-zinc-100 flex flex-col justify-between overflow-hidden select-none border border-white/15 rounded-xl transition-colors duration-700"
    >
      {/* Multi-stop ambient artwork gradients */}
      <div
        className="pointer-events-none absolute inset-0 transition-all duration-700"
        style={{
          background: `radial-gradient(circle at 18% 25%, ${palette.primary}44 0%, transparent 55%), radial-gradient(circle at 86% 78%, ${palette.secondary}3c 0%, transparent 58%)`,
        }}
      />
      {cover && (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-25 blur-2xl scale-125 pointer-events-none transition-all duration-700"
          style={{ backgroundImage: `url(${cover})` }}
        />
      )}

      {/* Corner-only Resize Handles */}
      {isElectron && (
        <>
          <Tooltip label={t('player.resizeCornerTitle')}><div
            onPointerDown={(e) => startCornerResize('nw', e)}
           
            className="app-no-drag absolute top-0 left-0 w-3.5 h-3.5 z-50 cursor-nwse-resize"
          /></Tooltip>
          <Tooltip label={t('player.resizeCornerTitle')}><div
            onPointerDown={(e) => startCornerResize('ne', e)}
           
            className="app-no-drag absolute top-0 right-0 w-3.5 h-3.5 z-50 cursor-nesw-resize"
          /></Tooltip>
          <Tooltip label={t('player.resizeCornerTitle')}><div
            onPointerDown={(e) => startCornerResize('sw', e)}
           
            className="app-no-drag absolute bottom-0 left-0 w-3.5 h-3.5 z-50 cursor-nesw-resize"
          /></Tooltip>
          <Tooltip label={t('player.resizeCornerTitle')}><div
            onPointerDown={(e) => startCornerResize('se', e)}
           
            className="app-no-drag absolute bottom-0 right-0 w-4 h-4 z-50 cursor-nwse-resize flex items-end justify-end p-0.5 group"
          >
            <span className="w-2 h-2 border-r-2 border-b-2 border-white/30 group-hover:border-white/70 rounded-br-[2px] transition" />
          </div></Tooltip>
        </>
      )}

      {/* Hidden auto-reveal top drag strip + contextual menu */}
      <div
        ref={menuRef}
        onMouseEnter={() => setTopHover(true)}
        onMouseLeave={() => setTopHover(false)}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenuOpen((v) => !v);
        }}
        className={`app-drag absolute top-0 left-0 right-0 z-40 h-9 px-3 flex items-center justify-between transition-all duration-200 ${
          headerVisible
            ? 'bg-gradient-to-b from-black/75 via-black/45 to-transparent wc-glass'
            : 'bg-transparent'
        }`}
      >
        <div
          className={`flex items-center gap-1.5 text-[11px] font-semibold text-zinc-100 transition-opacity duration-200 ${
            headerVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <AppLogo size={16} className="w-4 h-4 rounded-[3px] shadow" title="Driftune" />
          <span>Driftune</span>
        </div>

        <div className="app-no-drag relative flex items-center gap-1">
          <Tooltip label={t('player.miniMenuTitle')}><button aria-label={t('player.miniMenuTitle')}
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
           
            className={`w-6 h-6 rounded-md flex items-center justify-center transition cursor-pointer ${
              headerVisible
                ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_40%,transparent)] opacity-100'
                : 'text-zinc-300/60 hover:text-white opacity-40 hover:opacity-100'
            }`}
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button></Tooltip>

          {headerVisible && (
            <>
              <Tooltip label={t('player.expandFullPlayerTitle')}><button aria-label={t('player.expandFullPlayerTitle')}
                type="button"
                onClick={onExitMiniPlayer}
               
                className="w-6 h-6 rounded-md flex items-center justify-center text-zinc-200 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_30%,transparent)] transition cursor-pointer"
              >
                <Maximize2 className="w-3 h-3" />
              </button></Tooltip>

            </>
          )}

          {/* Contextual dropdown menu */}
          {menuOpen && createPortal(
            <div ref={miniMenuAnchor.panelRef} style={miniMenuAnchor.style} className="wc-anim-menu fixed w-52 max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] overflow-y-auto p-1.5 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]/95 border border-white/15 shadow-2xl wc-glass space-y-0.5 text-left z-50">
              <button
                type="button"
                disabled={!track}
                onClick={() => {
                  const next = !showLyrics;
                  setShowLyrics(next);
                  setMenuOpen(false);
                  if (next && track) onRequestLyrics?.();
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] disabled:opacity-40 flex items-center gap-2.5 cursor-pointer"
              >
                <Quote className="w-3.5 h-3.5 text-zinc-400" />
                <span>{showLyrics ? t('player.hideLyrics') : t('player.lyricsTooltipTitle')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onToggleAlwaysOnTop();
                  setMenuOpen(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] flex items-center gap-2.5 cursor-pointer"
              >
                {alwaysOnTop ? (
                  <PinOff className="w-3.5 h-3.5 text-zinc-400" />
                ) : (
                  <Pin className="w-3.5 h-3.5 text-zinc-400" />
                )}
                <span>{alwaysOnTop ? t('player.unpinAlwaysOnTop') : t('player.pinAlwaysOnTop')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onExitMiniPlayer();
                }}
                className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] flex items-center gap-2.5 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 text-zinc-400" />
                <span>{t('player.expandFullPlayerAction')}</span>
              </button>

              {isElectron && (
                <>
                  <div className="my-1 border-t border-white/[0.08]" />
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onWindowControl('minimize');
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl text-xs text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] flex items-center gap-2.5 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{t('player.minimizeWindow')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onWindowControl('close');
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl text-xs text-rose-300 hover:bg-rose-500/20 flex items-center gap-2.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{t('common.close')}</span>
                  </button>
                </>
              )}
            </div>, document.body)}
        </div>
      </div>

      {/* Main Content Area (switches between Player Card & Embedded Lyrics) */}
      {showLyrics ? (
        <div className="relative z-10 flex-1 min-h-0 px-4 pt-8 pb-1 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/[0.08]">
            <div className="min-w-0">
              <Tooltip label={track?.title ?? t('player.pickTrack')} className="w-full min-w-0"><div className="text-xs font-semibold text-white truncate">{track?.title}</div></Tooltip>
              <Tooltip label={lyricsData?.source === 'description'
                  ? lyricsData.syncedLines && lyricsData.syncedLines.length > 0
                    ? t('player.descriptionLyricsSynced')
                    : t('player.descriptionLyrics')
                  : lyricsData?.source === 'lrclib'
                    ? t('player.lrclibLyrics')
                    : t('player.lyricsDescriptionGeneric')} className="w-full min-w-0"><div className="text-[10px] text-zinc-400 truncate">
                {lyricsData?.source === 'description'
                  ? lyricsData.syncedLines && lyricsData.syncedLines.length > 0
                    ? t('player.descriptionLyricsSynced')
                    : t('player.descriptionLyrics')
                  : lyricsData?.source === 'lrclib'
                    ? t('player.lrclibLyrics')
                    : t('player.lyricsDescriptionGeneric')}
              </div></Tooltip>
            </div>
            <button
              type="button"
              onClick={() => setShowLyrics(false)}
              className="px-2.5 py-1 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_40%,transparent)] text-[11px] text-white cursor-pointer"
            >
              {t('player.back')}
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto pt-2 pr-1 space-y-1">
            {lyricsLoading ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: palette.highlight }} />
                {t('player.loadingLyrics')}
              </div>
            ) : lyricsData?.syncedLines && lyricsData.syncedLines.length > 0 ? (
              lyricsData.syncedLines.map((line, i) => (
                <button
                  key={`${line.timeMs}-${i}`}
                  type="button"
                  onClick={() => onSeek(line.timeMs / 1000)}
                  style={
                    i === activeSyncIndex
                      ? { color: '#ffffff', textShadow: `0 0 12px ${palette.glow}` }
                      : undefined
                  }
                  className={`w-full text-left px-2 py-1 rounded-lg text-xs transition cursor-pointer hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] ${
                    i === activeSyncIndex
                      ? 'font-bold bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)]'
                      : i < activeSyncIndex
                        ? 'text-[color:var(--text-muted)]'
                        : 'text-zinc-300'
                  }`}
                >
                  {line.text}
                </button>
              ))
            ) : lyricsData?.plainLyrics ? (
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-200 select-text">
                {lyricsData.plainLyrics}
              </div>
            ) : lyricsData?.description ? (
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-300 select-text">
                {lyricsData.description}
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-zinc-400 text-center px-4">
                {t('player.noLyrics')}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div
          className={`relative z-10 flex-1 min-h-0 overflow-hidden px-4 flex ${
            isExpandedCard
              ? 'pt-6 pb-1 flex-col items-center justify-evenly gap-1.5'
              : 'pt-3 pb-1 flex-col justify-center gap-1.5'
          }`}
        >
          {/* Artwork + Track Metadata */}
          <div
            className={`flex shrink-0 ${
              isExpandedCard
                ? 'flex-col items-center text-center gap-2 w-full'
                : 'items-center gap-3 min-w-0 w-full'
            }`}
          >
            <div
              style={{
                width: coverSize,
                height: coverSize,
                boxShadow: `0 10px 28px ${palette.glow.replace('0.52', '0.42')}, 0 0 0 1px rgba(255,255,255,0.16)`,
              }}
              className="rounded-2xl overflow-hidden shrink-0 bg-zinc-900 transition-all duration-200 relative"
            >
              {cover ? (
                <ArtworkImage src={cover} alt="" fallbackText={track?.title || t('player.trackFallback')} className="w-full h-full" />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Music className="w-1/3 h-1/3 text-[color:var(--text-muted)]" />
                </div>
              )}
            </div>

            <div className={`min-w-0 ${isExpandedCard ? 'w-full px-3' : 'flex-1'}`}>
              <Tooltip label={track ? track.title : t('player.noActiveTrack')} className="w-full min-w-0"><div
                style={{ fontSize: titlePx }}
                className="font-bold text-white truncate leading-snug"
              >
                {track ? track.title : t('player.noActiveTrack')}
              </div></Tooltip>
              <Tooltip label={track ? track.user?.username : t('player.pickTrack')} className="w-full min-w-0"><div
                style={{ fontSize: artistPx }}
                className="text-zinc-300/85 truncate mt-0.5"
              >
                {track ? track.user?.username : t('player.pickTrack')}
              </div></Tooltip>
            </div>

            {!isExpandedCard && (
              <Tooltip label={isLiked ? t('player.unlikeShort') : t('player.likeShort')}><button aria-label={isLiked ? t('player.unlikeShort') : t('player.likeShort')}
                type="button"
                onClick={onToggleLike}
                disabled={!track}
               
                style={{
                  ...mediaBtnStyle,
                  ...(isLiked
                    ? {
                        background: `linear-gradient(135deg, ${palette.primary}55, ${palette.secondary}55)`,
                        borderColor: `${palette.highlight}88`,
                        color: palette.highlight,
                      }
                    : {}),
                }}
                className="rounded-full border flex items-center justify-center transition cursor-pointer disabled:opacity-35 shrink-0 text-zinc-300 hover:text-white"
              >
                <Heart
                  style={{
                    width: iconSize,
                    height: iconSize,
                    ...(isLiked ? { fill: palette.highlight } : {}),
                  }}
                />
              </button></Tooltip>
            )}
          </div>

          {/* Transport Controls + Sleek Volume Slider */}
          <div
            className={`flex items-center shrink-0 ${
              isExpandedCard ? 'flex-col gap-1.5 w-full' : 'justify-between gap-2 w-full'
            }`}
          >
            <div className="flex items-center gap-2">
              <Tooltip label={t('player.shuffleOrderTitle')}><button aria-label={t('player.shuffleOrderTitle')}
                type="button"
                onClick={onToggleShuffle}
               
                style={{
                  ...mediaBtnStyle,
                  ...(shuffle
                    ? {
                        borderColor: `${palette.highlight}88`,
                        color: palette.highlight,
                      }
                    : {}),
                }}
                className="rounded-full border flex items-center justify-center text-zinc-300 hover:text-white hover:scale-105 transition cursor-pointer"
              >
                <Shuffle style={{ width: iconSize * 0.92, height: iconSize * 0.92 }} />
              </button></Tooltip>

              <Tooltip label={t('shared.shortcutPrevious')}><button aria-label={t('shared.shortcutPrevious')}
                type="button"
                onClick={onPrev}
                disabled={!track}
               
                style={mediaBtnStyle}
                className="rounded-full border flex items-center justify-center text-zinc-100 hover:scale-105 disabled:opacity-35 transition cursor-pointer"
              >
                <SkipBack style={{ width: iconSize, height: iconSize }} className="fill-current" />
              </button></Tooltip>

              <Tooltip label={isPlaying ? t('library.wavePause') : t('library.playTrack')}><button aria-label={isPlaying ? t('library.wavePause') : t('library.playTrack')}
                type="button"
                onClick={onTogglePlayPause}
                disabled={!track && !isLoading}
               
                style={playBtnStyle}
                className="rounded-full border text-white hover:brightness-110 hover:scale-105 active:scale-95 flex items-center justify-center disabled:opacity-40 transition cursor-pointer"
              >
                {isLoading ? (
                  <Loader2
                    style={{ width: playIconSize, height: playIconSize }}
                    className="animate-spin"
                  />
                ) : isPlaying ? (
                  <Pause
                    style={{ width: playIconSize, height: playIconSize }}
                    className="fill-white"
                  />
                ) : (
                  <Play
                    style={{ width: playIconSize, height: playIconSize }}
                    className="fill-white ml-0.5"
                  />
                )}
              </button></Tooltip>

              <Tooltip label={t('shared.shortcutNext')}><button aria-label={t('shared.shortcutNext')}
                type="button"
                onClick={onNext}
                disabled={!track}
               
                style={mediaBtnStyle}
                className="rounded-full border flex items-center justify-center text-zinc-100 hover:scale-105 disabled:opacity-35 transition cursor-pointer"
              >
                <SkipForward style={{ width: iconSize, height: iconSize }} className="fill-current" />
              </button></Tooltip>

              {isExpandedCard && (
                <Tooltip label={isLiked ? t('player.unlikeShort') : t('player.likeShort')}><button aria-label={isLiked ? t('player.unlikeShort') : t('player.likeShort')}
                  type="button"
                  onClick={onToggleLike}
                  disabled={!track}
                 
                  style={{
                    ...mediaBtnStyle,
                    ...(isLiked
                      ? {
                          background: `linear-gradient(135deg, ${palette.primary}55, ${palette.secondary}55)`,
                          borderColor: `${palette.highlight}88`,
                          color: palette.highlight,
                        }
                      : {}),
                  }}
                  className="rounded-full border flex items-center justify-center transition cursor-pointer disabled:opacity-35 text-zinc-300 hover:text-white hover:scale-105"
                >
                  <Heart
                    style={{
                      width: iconSize,
                      height: iconSize,
                      ...(isLiked ? { fill: palette.highlight } : {}),
                    }}
                  />
                </button></Tooltip>
              )}
            </div>

            <VolumeSlider
              volume={volume}
              isMuted={isMuted}
              accentColor={accentColor}
              palette={palette}
              widthClassName={isExpandedCard ? 'w-40' : 'w-24'}
              showPercent={isExpandedCard}
              compact={!isExpandedCard}
              onChange={onVolumeChange}
              onToggleMute={onToggleMute}
            />
          </div>
        </div>
      )}

      {/* Spacious Gradient Progress Bar safely inset from bottom edge */}
      <div className="relative z-10 px-4 pb-2.5 pt-0.5 shrink-0">
        <div className="flex items-center justify-between text-[10px] text-zinc-300/80 tabular-nums mb-0.5">
          <span>{formatDuration(currentTime * 1000)}</span>
          <span>{formatDuration(effectiveDur * 1000)}</span>
        </div>
        <div
          className="relative h-5 flex items-center cursor-pointer group"
          onPointerDown={(e) => {
            if (!effectiveDur) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setIsScrubbing(true);
            seekFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
          }}
          onPointerMove={(e) => {
            if (!effectiveDur) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
            setHoverSeek(ratio * 100);
            if (isScrubbing) {
              seekFromClientX(e.clientX, rect);
            }
          }}
          onPointerUp={() => setIsScrubbing(false)}
          onPointerCancel={() => setIsScrubbing(false)}
          onPointerLeave={() => {
            setHoverSeek(null);
            setIsScrubbing(false);
          }}
        >
          <div className="relative w-full h-2 group-hover:h-2.5 rounded-full bg-[color-mix(in_srgb,var(--wc-accent)_30%,transparent)] overflow-hidden transition-all">
            {hoverSeek !== null && (
              <div
                className="absolute inset-y-0 left-0 bg-[color-mix(in_srgb,var(--wc-accent)_50%,transparent)] pointer-events-none"
                style={{ width: `${hoverSeek}%` }}
              />
            )}
            <div
              className="h-full rounded-full transition-[width] duration-100"
              style={{
                width: `${pct}%`,
                background: `linear-gradient(90deg, ${palette.primary}, ${palette.secondary}, ${palette.highlight})`,
                boxShadow: `0 0 12px ${palette.glow}`,
              }}
            />
          </div>
          <div
            style={{
              left: `calc(${pct}% - 6px)`,
              backgroundColor: '#ffffff',
              boxShadow: `0 0 10px ${palette.highlight}`,
            }}
            className="pointer-events-none absolute w-3 h-3 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
          />
        </div>
      </div>
    </div>
  );
};
