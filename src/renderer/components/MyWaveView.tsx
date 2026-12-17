import { getHighResArtwork } from '../utils/format';
import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ListMusic,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  ThumbsDown,
  X,
} from 'lucide-react';
import type { ScTrack } from '../../shared/types';
import {
  WAVE_ACTIVITIES,
  WAVE_CHARACTERS,
  WAVE_GENRES,
  WAVE_MOODS,
  type WaveSettings,
  type WaveTrackItem,
  waveEmptyState,
} from '../../shared/wave';
import { TrackList } from './TrackList';
import { WaveStudio } from './WaveStudio';

export interface MyWaveViewProps {
  modern?: boolean;
  waveSettings: WaveSettings;
  waveTracks: WaveTrackItem[];
  loading: boolean;
  loadingMore: boolean;
  isWavePlaying: boolean;
  isWaveMode: boolean;
  currentTrack: ScTrack | null;
  isPlaying: boolean;
  likedSet: Set<number>;
  repostedSet: Set<number>;
  density: 'comfortable' | 'compact';
  accentColor: string;
  onChangeSettings: (next: WaveSettings) => void;
  onStartOrToggleWave: () => void;
  onRefreshWave: () => void;
  onLoadMoreWave: () => void;
  onNextWaveTrack: () => void;
  onDislikeWaveTrack: (track: ScTrack) => void;
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike: (track: ScTrack) => void;
  onToggleRepost: (track: ScTrack) => void;
  onAddToPlaylist: (track: ScTrack) => void;
  onAddToQueue: (track: ScTrack) => void;
  onOpenArtist: (userId: number) => void;
  onOpenLyrics?: (track: ScTrack) => void;
}

export const MyWaveView: React.FC<MyWaveViewProps> = ({
  modern = false,
  isWaveMode,
  onNextWaveTrack,
  waveSettings,
  waveTracks,
  loading,
  loadingMore,
  isWavePlaying,
  currentTrack,
  isPlaying,
  likedSet,
  repostedSet,
  density,
  accentColor,
  onChangeSettings,
  onStartOrToggleWave,
  onRefreshWave,
  onLoadMoreWave,
  onDislikeWaveTrack,
  onPlayTrack,
  onTogglePlayPause,
  onToggleLike,
  onToggleRepost,
  onAddToPlaylist,
  onAddToQueue,
  onOpenArtist,
  onOpenLyrics,
}) => {
  const [showTrackList, setShowTrackList] = useState(true);
  const [tuningMenuOpen, setTuningMenuOpen] = useState(false);

  useEffect(() => {
    if (!tuningMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTuningMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tuningMenuOpen]);

  const backgroundArt = currentTrack ? getHighResArtwork(currentTrack.artwork_url, currentTrack.user?.avatar_url) : '';
  const activeMoodLabel =
    waveSettings.mood !== 'any'
      ? WAVE_MOODS.find((m) => m.id === waveSettings.mood)?.label
      : null;
  const activeGenreLabel =
    waveSettings.genre !== 'all'
      ? WAVE_GENRES.find((g) => g.id === waveSettings.genre)?.label
      : null;
  const activeActivityLabel =
    waveSettings.activity !== 'any'
      ? WAVE_ACTIVITIES.find((a) => a.id === waveSettings.activity)?.label
      : null;
  const activeCharLabel =
    waveSettings.character !== 'balanced'
      ? WAVE_CHARACTERS.find((c) => c.id === waveSettings.character)?.label
      : null;

  const activeTags = [activeMoodLabel, activeGenreLabel, activeActivityLabel, activeCharLabel].filter(
    Boolean
  ) as string[];
  const hasCustomFilter = activeTags.length > 0;

  return (
    <div className="space-y-4">
      {modern ? <WaveStudio
        modern waveSettings={waveSettings} waveTracks={waveTracks} loading={loading} loadingMore={loadingMore}
        isWavePlaying={isWavePlaying} isWaveMode={isWaveMode} currentTrack={currentTrack} isPlaying={isPlaying}
        likedSet={likedSet} repostedSet={repostedSet} density={density} accentColor={accentColor}
        onChangeSettings={onChangeSettings} onStartOrToggleWave={onStartOrToggleWave} onRefreshWave={onRefreshWave}
        onLoadMoreWave={onLoadMoreWave} onNextWaveTrack={onNextWaveTrack} onDislikeWaveTrack={onDislikeWaveTrack}
        onPlayTrack={onPlayTrack} onTogglePlayPause={onTogglePlayPause} onToggleLike={onToggleLike}
        onToggleRepost={onToggleRepost} onAddToPlaylist={onAddToPlaylist} onAddToQueue={onAddToQueue}
        onOpenArtist={onOpenArtist} onOpenLyrics={onOpenLyrics} showTracks={showTrackList}
        onToggleTracks={() => setShowTrackList(v => !v)} onOpenTuning={() => setTuningMenuOpen(true)}
      /> : <>
      <section className="wave-hero relative overflow-hidden rounded-3xl min-h-[310px] flex flex-col items-center justify-center gap-5 isolate" style={{ '--wave-color': accentColor } as React.CSSProperties}>
        {backgroundArt && <div aria-hidden="true" className="absolute inset-[-15px] -z-10 opacity-65 blur-md bg-cover bg-center pointer-events-none" style={{ backgroundImage: `url("${backgroundArt}")` }} />}
        {!backgroundArt && <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-br from-slate-800/30 to-black" />}
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-black/30" />
        <button type="button" onClick={onStartOrToggleWave}
          className="relative flex items-center gap-3 text-3xl sm:text-4xl font-bold tracking-tight text-white px-7 py-4 rounded-full hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] transition cursor-pointer">
          {loading ? <Loader2 className="w-8 h-8 animate-spin" /> : isWavePlaying ? <Pause className="w-8 h-8 fill-white" /> : <Play className="w-8 h-8 fill-white" />}
          Моя волна
        </button>
        <div className="relative flex items-center justify-center flex-wrap gap-2 px-5">
          <button type="button" onClick={() => setTuningMenuOpen(true)} title="Настроить волну" aria-label="Настроить волну"
            className="h-10 w-10 flex items-center justify-center rounded-full border border-white/15 bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_40%,transparent)] transition cursor-pointer">
            <SlidersHorizontal className="w-4 h-4" />
          </button>
          {currentTrack && <button type="button" onClick={() => onDislikeWaveTrack(currentTrack)} title="Не предлагать в моей волне" aria-label="Не предлагать в моей волне" className="h-10 w-10 flex items-center justify-center rounded-full border border-white/15 bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] hover:text-rose-300 cursor-pointer"><ThumbsDown className="w-4 h-4" /></button>}
          {activeTags.map((tag) => <button key={tag} onClick={() => setTuningMenuOpen(true)} className="px-4 h-10 text-xs rounded-full bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] border border-white/10 hover:bg-[color-mix(in_srgb,var(--wc-accent)_40%,transparent)] cursor-pointer">{tag}</button>)}
        </div>
      </section>

      {/* Subtle discreet footer bar for expanding the 100-track queue */}
      <div className="flex items-center justify-between px-1 text-xs text-zinc-400">
        <button
          type="button"
          onClick={() => setShowTrackList((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:text-zinc-200 transition cursor-pointer"
        >
          <ListMusic className="w-3.5 h-3.5" style={showTrackList ? { color: accentColor } : undefined} />
          <span>Треки волны</span>
          {showTrackList ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {showTrackList && (
          <button
            type="button"
            onClick={onRefreshWave}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:text-zinc-200 transition cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Обновить песни</span>
          </button>
        )}
      </div>

      {/* Expandable Tracklist (up to 100+ tracks & Load More under vibe) */}
      {showTrackList && (
        <div className="space-y-3">
          <TrackList
            hideNumbers
            rows={waveTracks.map((w) => ({
              track: w.track,
            }))}
            currentTrackId={currentTrack?.id}
            isPlaying={isPlaying}
            likedSet={likedSet}
            repostedSet={repostedSet}
            density={density}
            accentColor={accentColor}
            onPlayTrack={onPlayTrack}
            onTogglePlayPause={onTogglePlayPause}
            onDislike={onDislikeWaveTrack}
            onToggleLike={onToggleLike}
            onToggleRepost={onToggleRepost}
            onAddToPlaylist={onAddToPlaylist}
            onAddToQueue={onAddToQueue}
            onOpenArtist={onOpenArtist}
            onOpenLyrics={onOpenLyrics}
            emptyTitle={loading ? 'Собираем вашу волну…' : waveEmptyState(waveSettings).title}
            emptySubtitle={waveEmptyState(waveSettings).subtitle}
          />

          {waveTracks.length > 0 && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={onLoadMoreWave}
                disabled={loading || loadingMore}
                style={{ borderColor: `color-mix(in srgb, ${accentColor} 33%, transparent)` }}
                className="h-10 px-6 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] border text-xs font-semibold text-white flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMore ? 'animate-spin' : ''}`} />
                {loadingMore ? 'Загрузка следующих треков…' : 'Загрузить ещё под вайб'}
              </button>
            </div>
          )}
        </div>
      )}

      </>}

      {/* Modal Menu for Mood, Genre, Activity & Character */}
      {tuningMenuOpen && (
        <div
          className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setTuningMenuOpen(false)}
        >
          <div
            className="app-dialog w-full max-w-2xl max-h-[85vh] flex flex-col rounded-3xl border border-white/15 bg-[color-mix(in_srgb,var(--wc-accent)_10%,#10101a)]/95 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4" style={{ color: accentColor }} />
                <div>
                  <h2 className="text-sm font-bold text-white">Настройка Моей волны</h2>
                  <p className="text-[11px] text-zinc-400">
                    Выберите настроение, жанр и характер потока
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {hasCustomFilter && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSettings({
                        mood: 'any',
                        activity: 'any',
                        character: 'balanced',
                        genre: 'all',
                      })
                    }
                    className="h-8 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] text-xs text-zinc-300 hover:text-white flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Сбросить
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTuningMenuOpen(false)}
                  className="w-8 h-8 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] text-zinc-300 hover:text-white flex items-center justify-center transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
              {/* Настроение */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Настроение
                </div>
                <div className="flex flex-wrap gap-2">
                  {WAVE_MOODS.map((m) => {
                    const active = waveSettings.mood === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onChangeSettings({ ...waveSettings, mood: m.id })}
                        style={
                          active
                            ? {
                                backgroundColor: `color-mix(in srgb, ${accentColor} 17%, transparent)`,
                                borderColor: `color-mix(in srgb, ${accentColor} 60%, transparent)`,
                                color: '#ffffff',
                              }
                            : undefined
                        }
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                          active
                            ? 'shadow-sm'
                            : 'bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] border-white/[0.08] text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_18%,transparent)] hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Жанр музыки */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Жанр музыки
                </div>
                <div className="flex flex-wrap gap-2">
                  {WAVE_GENRES.map((g) => {
                    const active = waveSettings.genre === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onChangeSettings({ ...waveSettings, genre: g.id })}
                        style={
                          active
                            ? {
                                backgroundColor: `color-mix(in srgb, ${accentColor} 17%, transparent)`,
                                borderColor: `color-mix(in srgb, ${accentColor} 60%, transparent)`,
                                color: '#ffffff',
                              }
                            : undefined
                        }
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                          active
                            ? 'shadow-sm'
                            : 'bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] border-white/[0.08] text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_18%,transparent)] hover:text-white'
                        }`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Занятие */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Занятие
                </div>
                <div className="flex flex-wrap gap-2">
                  {WAVE_ACTIVITIES.map((a) => {
                    const active = waveSettings.activity === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => onChangeSettings({ ...waveSettings, activity: a.id })}
                        style={
                          active
                            ? {
                                backgroundColor: `color-mix(in srgb, ${accentColor} 17%, transparent)`,
                                borderColor: `color-mix(in srgb, ${accentColor} 60%, transparent)`,
                                color: '#ffffff',
                              }
                            : undefined
                        }
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                          active
                            ? 'shadow-sm'
                            : 'bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] border-white/[0.08] text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_18%,transparent)] hover:text-white'
                        }`}
                      >
                        {a.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Характер */}
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Характер подбора
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {WAVE_CHARACTERS.map((c) => {
                    const active = waveSettings.character === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onChangeSettings({ ...waveSettings, character: c.id })}
                        style={
                          active
                            ? {
                                backgroundColor: `color-mix(in srgb, ${accentColor} 14%, transparent)`,
                                borderColor: `color-mix(in srgb, ${accentColor} 60%, transparent)`,
                              }
                            : undefined
                        }
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'text-white'
                            : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border-white/[0.08] text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-white">{c.label}</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">{c.description}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-white/[0.08] bg-black/25 flex items-center justify-between">
              <span className="text-xs text-zinc-400">
                {loading
                  ? 'Обновляем треки под выбранные параметры…'
                  : 'Настройки применены'}
              </span>
              <button
                type="button"
                onClick={() => setTuningMenuOpen(false)}
                style={{ backgroundColor: accentColor }}
                className="h-9 px-5 rounded-xl text-xs font-semibold text-white hover:brightness-110 transition cursor-pointer"
              >
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
