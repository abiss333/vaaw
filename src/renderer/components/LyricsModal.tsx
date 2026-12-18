import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  Music,
  Quote,
  Sparkles,
  X,
} from 'lucide-react';
import type { ScTrack, TrackLyricsResult } from '../../shared/types';
import { getHighResArtwork } from '../utils/format';
import { findActiveLyricsLineIndex } from '../../shared/lyrics';
import { clampLyricsOffsetMs, loadLyricsOffsetMs, saveLyricsOffsetMs } from '../utils/lyricsOffset';
import { LyricsOffsetControls } from './LyricsOffsetControls';
import { ArtworkImage } from './ArtworkImage';
import { useTrackMenu } from './TrackMenuProvider';

interface LyricsModalProps {
  open: boolean;
  track: ScTrack | null;
  lyrics: TrackLyricsResult | null;
  loading: boolean;
  isCurrentTrack: boolean;
  currentMs: number;
  accentColor: string;
  onSeek?: (ms: number) => void;
  onClose: () => void;
}

export const LyricsModal: React.FC<LyricsModalProps> = ({
  open,
  track,
  lyrics,
  loading,
  isCurrentTrack,
  currentMs,
  accentColor,
  onSeek,
  onClose,
}) => {
  const trackMenu = useTrackMenu();
  const [copied, setCopied] = useState(false);
  const [showRawDescription, setShowRawDescription] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const [lyricsOffsetMs, setLyricsOffsetMs] = useState(() => loadLyricsOffsetMs(track?.id));

  useEffect(() => {
    setLyricsOffsetMs(loadLyricsOffsetMs(track?.id));
  }, [track?.id, open]);

  const handleLyricsOffsetChange = (nextMs: number) => {
    const clamped = clampLyricsOffsetMs(nextMs);
    setLyricsOffsetMs(clamped);
    saveLyricsOffsetMs(track?.id, clamped);
  };

  useEffect(() => {
    setShowRawDescription(false);
    setCopied(false);
  }, [track?.id, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const syncedLines = lyrics?.syncedLines;
  const playbackMs = currentMs + lyricsOffsetMs;
  const activeSyncIndex = useMemo(() => {
    if (!isCurrentTrack || !syncedLines || syncedLines.length === 0) return -1;
    return findActiveLyricsLineIndex(syncedLines, playbackMs);
  }, [isCurrentTrack, syncedLines, playbackMs]);

  useEffect(() => {
    if (activeSyncIndex >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeSyncIndex]);

  if (!open || !track) return null;

  const cover = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
  const textToCopy = lyrics?.plainLyrics || lyrics?.description || '';

  const handleCopy = () => {
    if (!textToCopy) return;
    void navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const sourceBadge =
    lyrics?.source === 'description'
      ? lyrics.estimatedSync
        ? 'Синхронизация примерная · текст из описания'
        : 'Из описания трека SoundCloud'
      : lyrics?.source === 'lrclib'
        ? syncedLines && syncedLines.length > 0
          ? 'Синхронизированный текст (LRCLib)'
          : 'Текст песни (LRCLib)'
        : 'Текст недоступен';

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="app-dialog w-full max-w-2xl max-h-[84vh] flex flex-col rounded-3xl border border-white/15 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]/95 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="relative px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3"
          onContextMenu={trackMenu && track ? (event) => trackMenu.openTrackMenu(event, track) : undefined}
          title="ПКМ — действия с треком"
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{
              background: `linear-gradient(120deg, ${accentColor}38 0%, transparent 65%)`,
            }}
          />
          <div className="relative flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-zinc-800 border border-white/15">
              {cover ? (
                <ArtworkImage src={cover} alt="" fallbackText={track?.title || 'Трек'} className="w-full h-full" />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Music className="w-5 h-5 text-[color:var(--text-muted)]" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Quote className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                <h2 className="text-sm font-bold text-white truncate">{track.title}</h2>
              </div>
              <div className="text-xs text-zinc-400 truncate mt-0.5">
                {track.user?.username} ·{' '}
                <span className="text-zinc-300">{loading ? 'Загрузка текста…' : sourceBadge}</span>
              </div>
            </div>
          </div>

          <div className="relative flex items-center gap-1.5 shrink-0">
            {textToCopy && (
              <button aria-label="Копировать текст"
                type="button"
                onClick={handleCopy}
                title="Копировать текст"
                className="h-8 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border border-white/10 text-xs text-zinc-200 flex items-center gap-1.5 transition cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Скопировано' : 'Копировать'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть"
              className="w-8 h-8 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-400">
              <Loader2 className="w-7 h-7 animate-spin" style={{ color: accentColor }} />
              <p className="text-xs">Ищем текст в описании трека и базе текстов…</p>
            </div>
          ) : syncedLines && syncedLines.length > 0 && !showRawDescription ? (
            <div className="space-y-2 py-2">
              <div className="flex items-center justify-end pb-1">
                <LyricsOffsetControls offsetMs={lyricsOffsetMs} onChange={handleLyricsOffsetChange} />
              </div>
              {syncedLines.map((line, i) => {
                const isActive = i === activeSyncIndex;
                const isPast = activeSyncIndex >= 0 && i < activeSyncIndex;
                return (
                  <button
                    key={`${line.timeMs}-${i}`}
                    ref={isActive ? activeLineRef : undefined}
                    type="button"
                    onClick={() => isCurrentTrack && onSeek?.(Math.max(0, line.timeMs - lyricsOffsetMs))}
                    disabled={!isCurrentTrack || !onSeek}
                    style={
                      isActive
                        ? { color: '#ffffff', textShadow: `0 0 18px ${accentColor}88` }
                        : undefined
                    }
                    className={`w-full text-left px-3 py-1.5 rounded-xl transition leading-relaxed ${
                      isCurrentTrack && onSeek ? 'cursor-pointer hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)]' : 'cursor-default'
                    } ${
                      isActive
                        ? 'text-base sm:text-lg font-bold bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)]'
                        : isPast
                          ? 'text-sm text-[color:var(--text-muted)]'
                          : 'text-sm text-zinc-300'
                    }`}
                  >
                    {line.text}
                  </button>
                );
              })}
            </div>
          ) : lyrics?.plainLyrics && !showRawDescription ? (
            <div className="whitespace-pre-wrap text-[15px] leading-7 text-zinc-100 font-normal tracking-wide select-text">
              {lyrics.plainLyrics}
            </div>
          ) : lyrics?.description ? (
            <div className="space-y-3">
              {!lyrics.plainLyrics && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>
                    Текст песни не распознан автоматически, но у трека есть описание от автора:
                  </span>
                </div>
              )}
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200 bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.08] rounded-2xl p-4 select-text">
                {lyrics.description}
              </div>
            </div>
          ) : (
            <div className="py-14 text-center space-y-3">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] border border-white/10 flex items-center justify-center">
                <FileText className="w-5 h-5 text-[color:var(--text-muted)]" />
              </div>
              <div className="text-sm font-medium text-zinc-200">
                Текст песни не найден
              </div>
              <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
                Автор не добавил текст в описание на SoundCloud, а в базе текстов совпадений не нашлось.
              </p>
              {track.permalink_url && (
                <a
                  href={track.permalink_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] border border-white/10 text-xs text-zinc-200 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Открыть трек на SoundCloud
                </a>
              )}
            </div>
          )}
        </div>

        {/* Footer switch between Lyrics & Original SoundCloud Description when both exist */}
        {lyrics?.description && lyrics.plainLyrics && (
          <div className="px-5 py-2.5 border-t border-white/[0.08] bg-black/25 flex items-center justify-between text-xs">
            <span className="text-[color:var(--text-muted)]">
              {showRawDescription ? 'Показано описание трека SoundCloud' : 'Доступно описание автора'}
            </span>
            <button
              type="button"
              onClick={() => setShowRawDescription((v) => !v)}
              className="px-3 py-1 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] text-zinc-200 transition cursor-pointer"
            >
              {showRawDescription ? 'Вернуться к тексту песни' : 'Показать описание трека'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
