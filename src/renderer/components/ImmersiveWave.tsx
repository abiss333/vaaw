import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatDate } from '../../i18n/intl';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { ScPlayHistoryEntry, ScTrack } from '../../shared/types';
import type { WaveBackground } from '../../shared/customization';
import {
  WAVE_ACTIVITIES,
  WAVE_CHARACTERS,
  createDefaultWaveSettings,
  normalizeWaveSettings,
  type WaveSettings,
  type WaveTrackItem,
  waveHasCustomFilter,
} from '../../shared/wave';
import { WaveInterestsPicker } from './WaveInterestsPicker';
import { PageHero } from './PageHero';
import { TrackList } from './TrackList';
import { useTrackMenu } from './TrackMenuProvider';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';
import { TrackLink, UserLink } from './EntityLink';

export interface ImmersiveWaveProps {
  accentColor: string;
  waveSettings: WaveSettings;
  waveTracks: WaveTrackItem[];
  loading: boolean;
  loadingMore: boolean;
  isPlaying: boolean;
  isWavePlaying: boolean;
  isWaveMode: boolean;
  likedSet: Set<number>;
  repostedSet: Set<number>;
  density?: 'comfortable' | 'compact';
  /** Недавние прослушивания для блока «Продолжить слушать». */
  history: ScPlayHistoryEntry[];
  onChangeSettings: (next: WaveSettings) => void;
  onStartOrToggleWave: () => void;
  onRefreshWave: () => void;
  onLoadMoreWave: () => void;
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike: (track: ScTrack) => void;
  onToggleRepost: (track: ScTrack) => void;
  onAddToPlaylist: (track: ScTrack) => void;
  onAddToQueue: (track: ScTrack) => void;
  onDislikeWaveTrack: (track: ScTrack) => void;
  onOpenArtist: (userId: number) => void;
  onOpenTrack?: (track: ScTrack) => void;
  onOpenLyrics?: (track: ScTrack) => void;
  /** Id текущего играющего трека (подсветка активной строки). */
  currentTrackId?: number;
  /** Вариант фона героя «Моей волны» (настройка оформления). */
  waveBackground?: WaveBackground;
}

const relTime = (ts: number): string => {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return t('library.waveJustNow');
  const m = Math.floor(s / 60);
  if (m < 60) return t('library.waveMinutesAgo', { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t('library.waveHoursAgo', { count: h });
  const d = Math.floor(h / 24);
  if (d < 30) return t('library.waveDaysAgo', { count: d });
  return formatDate(ts);
};

/** «Свежесть» прослушивания: 1 — играли сегодня, затухает до 0.08 за 21 день. */
const freshness = (ts: number): number => {
  const days = (Date.now() - ts) / 86_400_000;
  return Math.max(0.08, Math.min(1, 1 - days / 21));
};

export const ImmersiveWave: React.FC<ImmersiveWaveProps> = ({
  accentColor,
  waveSettings,
  waveTracks,
  loading,
  loadingMore,
  isPlaying,
  isWavePlaying,
  likedSet,
  repostedSet,
  density = 'comfortable',
  history,
  onChangeSettings,
  onStartOrToggleWave,
  onRefreshWave,
  onLoadMoreWave,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
  onToggleRepost,
  onAddToPlaylist,
  onAddToQueue,
  onDislikeWaveTrack,
  onOpenArtist,
  onOpenTrack,
  onOpenLyrics,
  currentTrackId,
  waveBackground = 'aurora',
}) => {
  const trackMenu = useTrackMenu();
  const [tuningOpen, setTuningOpen] = useState(false);
  // Draft редактируется локально и применяется только по «Применить и обновить волну»,
  // чтобы каждый чип не перезагружал выдачу.
  const [draft, setDraft] = useState<WaveSettings>(waveSettings);
  useEffect(() => {
    if (tuningOpen) setDraft(waveSettings);
    // waveSettings намеренно не в зависимостях: внешнее обновление не должно затирать черновик
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tuningOpen]);
  const [showTracks, setShowTracks] = useState(true);
  const tunePanelRef = useRef<HTMLDivElement | null>(null);

  // Модалка «Настроить волну»: Esc закрывает, Tab не уходит за пределы панели.
  useEffect(() => {
    if (!tuningOpen) return;
    const panel = tunePanelRef.current;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      panel
        ? [...panel.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')]
        : [];
    focusables()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setTuningOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      previouslyFocused?.focus();
    };
  }, [tuningOpen]);

  const flatTracks = useMemo(() => waveTracks.map((item) => item.track), [waveTracks]);
  const collageArts = useMemo(() => {
    const seen = new Set<string>();
    const arts: Array<{ src: string; title: string; track: ScTrack }> = [];
    for (const track of flatTracks) {
      const src = getHighResArtwork(track.artwork_url);
      if (src && !seen.has(src)) {
        seen.add(src);
        arts.push({ src, title: track.title, track });
      }
      if (arts.length >= 4) break;
    }
    return arts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flatTracks]);
  const rows = useMemo(() => waveTracks.map((item) => ({ track: item.track })), [waveTracks]);

  const continueListening = useMemo(() => {
    const seen = new Set<number>();
    const picks: ScPlayHistoryEntry[] = [];
    for (const entry of history) {
      const id = entry?.track?.id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      picks.push(entry);
      if (picks.length >= 3) break;
    }
    return picks;
  }, [history]);

  const ctaGradient = `linear-gradient(135deg, color-mix(in srgb, ${accentColor} 82%, #ffb03a), ${accentColor})`;
  const playingWave = isWavePlaying;

  return (
    <div className="text-zinc-100 @container">
      <div className="space-y-7">
        {/* ===== Hero: «Моя волна» (PageHero, этап 2) ===== */}
        <PageHero
          className={`relative overflow-hidden px-8 py-10${waveBackground === 'cosmos' ? ' wave-hero-cosmos' : ''}`}
          style={waveBackground === 'cosmos' ? undefined : {
            background:
              'radial-gradient(ellipse 70% 110% at 78% 45%, color-mix(in srgb, var(--wc-accent) 22%, transparent), transparent 62%), linear-gradient(115deg, color-mix(in srgb, var(--wc-accent) 9%, var(--bg-elevated)) 0%, var(--bg-elevated) 55%, var(--bg-base) 100%)',
          }}
          cover={(
            <div aria-hidden="true" className="wave-hero-art select-none">
            {collageArts.length > 0 ? (
              <div className="relative w-64 h-44 xl:w-80 xl:h-64">
                {[
                  'absolute left-0 top-6 w-28 h-28 xl:w-36 xl:h-36 rounded-2xl rotate-[-10deg]',
                  'absolute left-20 xl:left-28 top-2 w-32 h-32 xl:w-40 xl:h-40 rounded-2xl rotate-[6deg]',
                  'absolute right-0 top-0 w-36 h-36 xl:w-48 xl:h-48 rounded-[26px] rotate-[2deg]',
                  'absolute left-10 xl:left-16 top-16 xl:top-24 w-24 h-24 xl:w-28 xl:h-28 rounded-2xl rotate-[12deg]',
                ]
                  .slice(0, collageArts.length)
                  .map((position, i) => {
                    const art = collageArts[i];
                    return (
                      <Tooltip label={t('library.trackContextMenu', { title: art.title })}><div
                        key={art.src}
                        className={`${position} overflow-hidden border border-white/10 shadow-2xl shadow-black/50`}
                       
                        onContextMenu={trackMenu ? (event) => trackMenu.openTrackMenu(event, art.track, flatTracks) : undefined}
                      >
                        <ArtworkImage
                          src={art.src}
                          alt=""
                          fallbackText={art.title}
                          className="w-full h-full object-cover"
                        />
                      </div></Tooltip>
                    );
                  })}
              </div>
            ) : loading ? (
              <div className="relative w-64 h-44 xl:w-80 xl:h-64">
                {[
                  'absolute left-0 top-6 w-28 h-28 xl:w-36 xl:h-36 rounded-2xl rotate-[-10deg]',
                  'absolute left-20 xl:left-28 top-2 w-32 h-32 xl:w-40 xl:h-40 rounded-2xl rotate-[6deg]',
                  'absolute right-0 top-0 w-36 h-36 xl:w-48 xl:h-48 rounded-[26px] rotate-[2deg]',
                ].map((position, i) => (
                  <div key={i} className={`${position} bg-white/[0.06] border border-white/[0.08] animate-pulse`} />
                ))}
              </div>
            ) : (
              <div className="relative w-64 h-44 xl:w-80 xl:h-64">
                <div className="absolute left-0 top-6 w-28 h-28 xl:w-36 xl:h-36 rounded-2xl rotate-[-10deg] border border-white/[0.07]" style={{ background: 'linear-gradient(150deg,#2a2140 0%,#181428 100%)' }} />
                <div className="absolute left-20 xl:left-28 top-2 w-32 h-32 xl:w-40 xl:h-40 rounded-2xl rotate-[6deg] border border-white/[0.07]" style={{ background: 'linear-gradient(160deg,#33202a 0%,#1c1218 100%)' }} />
                <div className="absolute right-0 top-0 w-36 h-36 xl:w-48 xl:h-48 rounded-[26px] rotate-[2deg] border border-white/[0.07]" style={{ background: 'linear-gradient(155deg,#3a2a12 0%,#201810 100%)' }} />
              </div>
            )}
          </div>
          )}
          coverPosition="end"
          kicker={(
            <span className="tracking-[0.22em]">
              {t('library.waveKicker')}
            </span>
          )}
          title={(
            <>
              {t('library.waveTitle')}<span style={{ color: accentColor }}>.</span>
            </>
          )}
          onPlayAll={onStartOrToggleWave}
          playing={playingWave}
          playAllLabel={playingWave ? t('library.wavePause') : t('library.waveListen')}
          playAllDisabled={false}
        >
          <button
            type="button"
            onClick={() => setTuningOpen(true)}
            className="h-[2.75rem] px-6 rounded-full inline-flex items-center gap-2 text-[15px] font-semibold text-zinc-100 border border-white/15 bg-white/[0.04] hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] hover:text-white transition cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-zinc-400" />
            {t('library.waveTune')}
          </button>
        </PageHero>

        {/* ===== Продолжить слушать ===== */}
        {continueListening.length > 0 && (
          <section>
            <h2 className="text-[15px] font-extrabold text-zinc-100 tracking-tight mb-3">{t('library.continueListening')}</h2>
            <div className="flex flex-wrap gap-3 min-w-0">
              {continueListening.map((entry) => {
                const track = entry.track;
                const art = getHighResArtwork(track.artwork_url);
                const pct = Math.round(freshness(entry.played_at) * 100);
                return (
                  <Tooltip label={t('library.listenedContextMenu', { when: relTime(entry.played_at) })} className="flex-1 basis-[240px] min-w-[240px] max-w-full"><div
                    key={track.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onPlayTrack(track, continueListening.map((item) => item.track))}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onPlayTrack(track, continueListening.map((item) => item.track));
                      }
                    }}
                    onContextMenu={trackMenu ? (event) => trackMenu.openTrackMenu(event, track, continueListening.map((item) => item.track)) : undefined}
                   
                    className="group w-full min-w-0 max-w-full text-left flex items-center gap-3 lg:gap-4 rounded-2xl border border-white/[0.06] bg-[var(--bg-elevated)] hover:border-white/[0.14] p-3 lg:p-4 transition cursor-pointer flex-1 basis-[240px] min-w-[240px]"
                  >
                    {art ? (
                      <ArtworkImage src={art} alt="" fallbackText={track.title} className="w-16 h-16 rounded-xl shrink-0" />
                    ) : (
                      <div className="w-16 h-16 rounded-xl shrink-0 flex items-center justify-center text-xs font-bold text-[color:var(--text-muted)] bg-gradient-to-br from-violet-700/60 to-indigo-950/80">
                        {(track.title || '?').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span className="min-w-0 flex-1">
                      <Tooltip label={track.title} className="block w-full min-w-0"><TrackLink track={track} onOpenTrack={onOpenTrack} className="block w-full text-[14px] font-semibold text-zinc-100 truncate group-hover:text-white">
                        {track.title}
                      </TrackLink></Tooltip>
                      <Tooltip label={track.user?.username || t('library.unknownArtist')} className="block w-full min-w-0"><UserLink userId={track.user?.id} onOpen={onOpenArtist} className="block w-full mt-0.5 text-[12px] text-[color:var(--text-muted)] truncate">
                        {track.user?.username || t('library.unknownArtist')}
                      </UserLink></Tooltip>
                      <span className="block mt-2 h-[3px] rounded-full bg-white/[0.08] overflow-hidden">
                        <span
                          className="block h-full rounded-full"
                          style={{ width: `${pct}%`, background: accentColor }}
                        />
                      </span>
                    </span>
                    <span className="text-[11px] text-[color:var(--text-muted)] tabular-nums shrink-0 self-start whitespace-nowrap select-none">
                      {formatDuration(track.duration)}
                    </span>
                  </div></Tooltip>
                );
              })}
            </div>
          </section>
        )}

        {/* ===== Треки вашей волны ===== */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-[17px] font-extrabold tracking-tight text-zinc-100">{t('library.waveTracks')}</h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefreshWave}
                disabled={loading}
                className="h-8 px-3.5 rounded-lg inline-flex items-center gap-1.5 text-[12px] font-semibold text-zinc-300 border border-white/[0.1] bg-white/[0.04] hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] hover:text-white transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                {t('library.refresh')}
              </button>
              <button
                type="button"
                onClick={() => setShowTracks((v) => !v)}
                aria-label={showTracks ? t('library.waveHideList') : t('library.waveShowList')}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-zinc-400 border border-white/[0.1] bg-white/[0.04] hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] hover:text-white transition cursor-pointer"
              >
                {showTracks ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {showTracks && (
            <>
              {rows.length > 0 ? (
                <TrackList
                  rows={rows}
                  isPlaying={isPlaying}
                  likedSet={likedSet}
                  repostedSet={repostedSet}
                  density={density}
                  accentColor={accentColor}
                  currentTrackId={currentTrackId}
                  onPlayTrack={onPlayTrack}
                  onTogglePlayPause={onTogglePlayPause}
                  onToggleLike={onToggleLike}
                  onToggleRepost={onToggleRepost}
                  onAddToPlaylist={onAddToPlaylist}
                  onAddToQueue={onAddToQueue}
                  onDislike={onDislikeWaveTrack}
                  onOpenArtist={onOpenArtist}
                  onOpenTrack={onOpenTrack}
                  onOpenLyrics={onOpenLyrics}
                  emptyTitle={t('library.waveLoadingTitle')}
                  emptySubtitle={t('library.waveLoadingSubtitle')}
                />
              ) : loading ? (
                <div className="rounded-2xl border border-white/[0.06] bg-[var(--bg-elevated)] p-6 space-y-3">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-3 animate-pulse">
                      <div className="w-11 h-11 rounded-lg bg-white/[0.05]" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3 rounded bg-white/[0.06] w-2/5" />
                        <div className="h-2.5 rounded bg-white/[0.04] w-1/4" />
                      </div>
                      <Loader2 className="w-4 h-4 animate-spin text-[color:var(--text-muted)]" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-white/[0.06] bg-[var(--bg-elevated)] px-6 py-12 text-center">
                  <p className="text-sm font-semibold text-zinc-300">{waveHasCustomFilter(waveSettings) ? t('shared.waveFilteredTitle') : t('library.waveNoTracksTitle')}</p>
                  <p className="mt-1 text-xs text-[color:var(--text-muted)]">{waveHasCustomFilter(waveSettings) ? t('shared.waveFilteredSubtitle') : t('library.waveNoTracksSubtitle')}</p>
                  <button
                    type="button"
                    onClick={onRefreshWave}
                    className="mt-4 h-9 px-5 rounded-xl text-xs font-bold text-[#1a0d00] cursor-pointer hover:brightness-110"
                    style={{ background: ctaGradient }}
                  >
                    {t('library.refreshWave')}
                  </button>
                </div>
              )}
              {rows.length > 0 && (
                <div className="flex justify-center pt-4">
                  <button
                    type="button"
                    onClick={onLoadMoreWave}
                    disabled={loadingMore}
                    className="h-10 px-6 rounded-xl border text-xs font-semibold text-zinc-200 bg-white/[0.05] hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] transition cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
                    style={{ borderColor: `color-mix(in srgb, ${accentColor} 35%, transparent)` }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingMore ? 'animate-spin' : ''}`} />
                    {loadingMore ? t('library.waveLoadingMore') : t('library.waveLoadMore')}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* ===== Модалка «Настроить» (те же параметры волны, что и раньше) ===== */}
      {tuningOpen && (
        <div
          className="app-backdrop fixed inset-0 z-[200] bg-black/70 wc-glass flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('library.waveTuneTitle')}
          onClick={() => setTuningOpen(false)}
        >
          {/* Блок C: футер с кнопками закреплён снизу и не уезжает при прокрутке. */}
          <div
            ref={tunePanelRef}
            className="@container w-full max-w-2xl max-h-[80vh] flex flex-col rounded-3xl border border-white/[0.08] bg-[var(--bg-elevated)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.06]">
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-white">{t('library.waveTuneTitle')}</h3>
                <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{t('library.waveTuneSub')}</p>
              </div>
              <button
                type="button"
                onClick={() => setTuningOpen(false)}
                aria-label={t('common.close')}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[color:var(--text-muted)] hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 [scroll-padding-bottom:1rem]">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)] mb-1.5">{t('library.waveSectionGenresMoods')}</p>
              <WaveInterestsPicker
                genres={draft.genres ?? []}
                moods={draft.moods ?? []}
                onChange={(next) => setDraft((d) => ({ ...d, genres: next.genres, moods: next.moods }))}
                accentColor={accentColor}
              />
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)] mb-1.5">{t('library.waveSectionActivity')}</p>
              <div className="flex flex-wrap gap-1.5">
                {WAVE_ACTIVITIES.map((opt) => {
                  const active = draft.activity === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, activity: opt.id }))}
                      className="h-8 px-3.5 rounded-full text-[12px] font-medium border transition cursor-pointer"
                      style={
                        active
                          ? {
                              backgroundColor: `color-mix(in srgb, ${accentColor} 22%, transparent)`,
                              borderColor: accentColor,
                              color: '#fff',
                            }
                          : { borderColor: 'rgba(255,255,255,0.09)', color: '#c4c4cc', background: 'rgba(255,255,255,0.03)' }
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)] mb-1.5">{t('library.waveSectionCharacter')}</p>
              <div className="grid grid-cols-1 @min-[30rem]:grid-cols-3 gap-2">
                {WAVE_CHARACTERS.map((opt) => {
                  const active = draft.character === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, character: opt.id }))}
                      className="rounded-2xl border p-3 text-left transition cursor-pointer"
                      style={
                        active
                          ? { borderColor: accentColor, background: `color-mix(in srgb, ${accentColor} 14%, transparent)` }
                          : { borderColor: 'rgba(255,255,255,0.09)', background: 'rgba(255,255,255,0.03)' }
                      }
                    >
                      <span className="block text-[12px] font-bold text-zinc-100">{opt.label}</span>
                      <span className="block mt-1 text-[10px] leading-snug text-zinc-300">{opt.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            </div>

            <div className="shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-t border-white/[0.06] bg-[color-mix(in_srgb,var(--bg-elevated)_88%,transparent)] backdrop-blur-md">
              <button
                type="button"
                onClick={() => setDraft(createDefaultWaveSettings())}
                className="h-10 px-4 rounded-xl text-xs font-medium text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,transparent)] transition cursor-pointer"
              >
                {t('library.waveReset')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeSettings(normalizeWaveSettings(draft));
                  setTuningOpen(false);
                }}
                className="h-10 px-5 rounded-xl text-xs font-bold text-white flex items-center gap-2 transition cursor-pointer hover:brightness-110"
                style={{ background: `linear-gradient(135deg, ${accentColor}, color-mix(in srgb, ${accentColor} 55%, #7c3aed))` }}
              >
                <RefreshCw className="w-4 h-4" />
                {t('library.waveApplyAndRefresh')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
