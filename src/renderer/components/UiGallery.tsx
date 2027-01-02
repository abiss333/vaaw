/**
 * Галерея компонентов Driftune — скрытая страница дизайн-системы.
 *
 * Доступна ТОЛЬКО в dev-режиме (vite dev) и в демо-сборке для тестов (VITE_UI_GALLERY=1,
 * так собирает `npm run ui:shots`); в релизную сборку код не попадает (маршрут отсекается
 * на этапе бандлинга). Плюс рантайм-страховка: под пресловутым window.driftune (Windows-приложение)
 * страница не рендерится даже при сборке с флагом.
 *
 * Все данные демонстрационные (services/demoData), реальных аккаунтов и токенов здесь нет.
 * Принудительные состояния наведения/фокуса задаются атрибутами data-force-hover / data-force-focus
 * (см. блок «Галерея компонентов» в styles.css) — для скриншотов без мыши и без перемещения фокуса.
 */
import React, { useState } from 'react';
import {
  AudioWaveform,
  Compass,
  Heart,
  ListMusic,
  Moon,
  PictureInPicture2,
  Play,
  Quote,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { ScTrack } from '../../shared/types';
import { DEMO_PLAYLISTS, DEMO_TRACKS, DEMO_USER, generateDemoWaveform } from '../services/demoData';
import { getHighResArtwork } from '../utils/format';
import { t } from '../../i18n';
import { TrackList } from './TrackList';
import { PageHero } from './PageHero';
import { PlayerBar } from './PlayerBar';
import { ImmersiveNowPlaying } from './ImmersiveNowPlaying';
import { QueueDrawer } from './QueueDrawer';
import { ArtworkImage } from './ArtworkImage';
import { Toggle } from './Toggle';
import { NavRow, SectionLabel } from './NavRow';
import { Tooltip } from './Tooltip';
import { Card as SettingsCard } from './ImmersiveSettings';
import { waveChipClass, waveChipStyle } from './WaveInterestsPicker';
import { VerifyCard } from './VerifyCard';
import { StudioUploadPage } from './StudioUploadPage';

const ACCENT = '#ff5500';
const noop = () => undefined;

const FROZEN_NOW = Date.UTC(2026, 11, 17, 15, 0, 0);

const Section: React.FC<{ id: string; title: string; hint?: string; children: React.ReactNode }> = ({ id, title, hint, children }) => (
  <section data-gallery-section={id} id={`section-${id}`} className="glass rounded-[var(--radius-panel)] p-5 sm:p-6 space-y-4">
    <div className="flex items-baseline justify-between gap-4 border-b border-white/[0.06] pb-3">
      <div>
        <h2 className="text-sm font-bold tracking-tight text-zinc-100">{title}</h2>
        {hint ? <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{hint}</p> : null}
      </div>
      <code className="text-[10px] text-[color:var(--text-muted)] shrink-0">{id}</code>
    </div>
    {children}
  </section>
);

const StateLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="w-20 shrink-0 text-right text-[10px] font-semibold uppercase tracking-wider text-[color:var(--text-muted)] self-center">{children}</span>
);

/** Статичная реплика строки трека из TrackList для насильственных состояний (hover/focus).
 *  Базовые состояния (играет/лайкнут/обычный) показываются настоящим TrackList ниже. */
const TrackRowReplica: React.FC<{ track: ScTrack; force?: 'hover' | 'focus'; note: string }> = ({ track, force, note }) => {
  const art = getHighResArtwork(track.artwork_url);
  return (
    <div
      role="button"
      tabIndex={-1}
      aria-label={`${track.title} — ${note}`}
      data-force-hover={force === 'hover' || undefined}
      data-force-focus={force === 'focus' || undefined}
      className="track-row-opt wc-track-row wc-row-border @container group grid grid-cols-[2.5rem_minmax(0,1fr)_6rem_4.5rem_5rem_3.25rem_1.75rem] items-center gap-x-4 px-4 h-[3.375rem] rounded-[var(--radius-row)] border transition select-none cursor-pointer"
    >
      <div className="track-row-art relative w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-zinc-800 border border-white/[0.08]">
        <ArtworkImage src={art} alt="" fallbackText={track.title} className="w-full h-full" />
      </div>
      <div className="min-w-0 flex-1">
        <Tooltip label={track.title} className="w-full min-w-0"><div className="text-[13px] font-semibold text-zinc-100 truncate">{track.title}</div></Tooltip>
        <Tooltip label={track.user?.username} className="w-full min-w-0"><div className="text-[11px] text-[color:var(--text-muted)] truncate mt-0.5">{track.user?.username}</div></Tooltip>
      </div>
      <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--text-muted)] text-center">{note}</span>
    </div>
  );
};

/** Реплика сетки обложки «продолжить прослушивание» из ImmersiveWave (кнопка-карточка трека). */
const WaveContinueCard: React.FC<{ track: ScTrack; hovered?: boolean }> = ({ track, hovered }) => {
  const art = getHighResArtwork(track.artwork_url);
  return (
    <button
      type="button"
      data-force-hover={hovered || undefined}
      className="glass group text-left flex items-center gap-4 rounded-[var(--radius-panel)] hover:border-white/[0.14] p-4 transition cursor-pointer w-[340px]"
    >
      <ArtworkImage src={art} alt="" fallbackText={track.title} className="w-16 h-16 rounded-xl shrink-0" />
      <span className="min-w-0 flex-1">
        <Tooltip label={track.title} className="w-full min-w-0"><span className="block text-[14px] font-semibold text-zinc-100 truncate">{track.title}</span></Tooltip>
        <Tooltip label={track.user?.username} className="w-full min-w-0"><span className="block mt-0.5 text-[12px] text-[color:var(--text-muted)] truncate">{track.user?.username}</span></Tooltip>
        <span className="block mt-2 h-[3px] rounded-full bg-white/[0.08] overflow-hidden">
          <span className="block h-full rounded-full" style={{ width: '42%', background: ACCENT }} />
        </span>
      </span>
    </button>
  );
};

/** Реплика карточки подборки из ленты рекомендаций (Discover). */
const DiscoverCard: React.FC<{ title: string; subtitle: string; hovered?: boolean }> = ({ title, subtitle, hovered }) => (
  <button
    type="button"
    data-force-hover={hovered || undefined}
    className="glass group p-3 rounded-[var(--radius-panel)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] text-left transition cursor-pointer w-[190px]"
  >
    <div className="aspect-square rounded-xl overflow-hidden bg-zinc-800 mb-2.5 relative border border-white/[0.08]">
      <ArtworkImage src={DEMO_PLAYLISTS[0].artwork_url ?? null} alt="" fallbackText={title} className="w-full h-full" />
      <div
        style={{ backgroundColor: ACCENT }}
        className={`absolute right-2 bottom-2 w-9 h-9 rounded-full text-white flex items-center justify-center shadow-lg transition ${hovered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'}`}
      >
        <Play className="w-4 h-4 fill-white ml-0.5" />
      </div>
    </div>
    <Tooltip label={title} className="w-full min-w-0"><div className="text-xs font-semibold text-white truncate">{title}</div></Tooltip>
    <Tooltip label={subtitle} className="w-full min-w-0"><div className="text-[11px] text-zinc-400 truncate mt-0.5">{subtitle}</div></Tooltip>
  </button>
);

/** Реплика плитки плейлиста из сайдбара. */
const PlaylistTileReplica: React.FC<{ title: string; active?: boolean; force?: 'hover' | 'focus'; noCover?: boolean }> = ({ title, active, force, noCover }) => (
  <button
    type="button"
    aria-label={title}
    data-force-hover={force === 'hover' || undefined}
    data-force-focus={force === 'focus' || undefined}
    style={active ? { background: `color-mix(in srgb, ${ACCENT} 15%, transparent)`, borderColor: `color-mix(in srgb, ${ACCENT} 40%, transparent)` } : undefined}
    className={`gallery-tile w-full flex items-center justify-center p-1.5 rounded-xl text-left border transition cursor-pointer ${
      active ? 'is-active-nav' : 'border-white/[0.06] hover:bg-white/[0.04]'
    }`}
  >
    {noCover ? (
      <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-white/[0.06] flex items-center justify-center shrink-0">
        <ListMusic className="w-3.5 h-3.5 text-[color:var(--text-muted)]" />
      </div>
    ) : (
      <ArtworkImage src={DEMO_PLAYLISTS[0].artwork_url ?? null} alt="" fallbackText={title} className="w-8 h-8 rounded-lg shrink-0 bg-zinc-800 border border-white/10" />
    )}
  </button>
);

const ItemAction: React.FC<{ label: string; danger?: boolean; hovered?: boolean }> = ({ label, danger, hovered }) => (
  <button
    type="button"
    className={`w-full text-left px-3 py-2 rounded-lg text-xs cursor-pointer transition ${
      danger ? 'text-rose-300' : 'text-zinc-200'
    } ${hovered ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)]' : ''}`}
  >
    {label}
  </button>
);

const DEMO_ROWS = DEMO_TRACKS.slice(0, 4).map((track) => ({ track }));
const QUEUE_TRACKS = DEMO_TRACKS.slice(0, 5);
const waveform = generateDemoWaveform(1001, 160);

export const UiGallery: React.FC = () => {
  const [toggleA, setToggleA] = useState(true);
  const [toggleB, setToggleB] = useState(false);
  const accent = ACCENT;

  return (
    <div className="gallery h-full overflow-y-auto bg-[var(--bg-base)] text-zinc-100">
      <div className="app-content max-w-[1180px] mx-auto px-6 py-8 space-y-6">
        {/* Шапка */}
        <header className="space-y-3 border-b border-white/[0.07] pb-6">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-extrabold tracking-tight text-white">{t('demo.gallery.title')}</h1>
            <span className="h-6 px-2.5 inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/10 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">
              dev · demo
            </span>
          </div>
          <p className="text-xs text-[color:var(--text-muted)] max-w-2xl leading-relaxed">
            {t('demo.gallery.introPre')}<code className="text-zinc-400">/#/ui-gallery</code>{t('demo.gallery.introMid')}<code className="text-zinc-400">data-force-hover</code> / <code className="text-zinc-400">data-force-focus</code>{t('demo.gallery.introPost')}
          </p>
        </header>

        {/* 1. Кнопки плеера */}
        <Section id="player-buttons" title={t('demo.gallery.secPlayerButtonsTitle')} hint={t('demo.gallery.secPlayerButtonsHint')}>
          {([
            { note: t('demo.gallery.stateDefault'), force: undefined },
            { note: 'Hover', force: 'hover' },
            { note: 'Active', force: 'active' },
            { note: 'Focus', force: 'focus' },
          ] as const).map(({ note, force }) => (
            <div key={note} className="flex items-center gap-4">
              <StateLabel>{note}</StateLabel>
              <div className="flex items-center gap-3">
                <Tooltip label={t('library.shuffle')}><button type="button" aria-label={t('library.shuffle')} data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="w-7 h-7 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer text-zinc-400 hover:text-white">
                  <Shuffle className="w-3.5 h-3.5" />
                </button></Tooltip>
                <Tooltip label={t('shared.shortcutPrevious')}><button type="button" aria-label={t('shared.shortcutPrevious')} data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer">
                  <SkipBack className="w-4 h-4 fill-current" />
                </button></Tooltip>
                <Tooltip label={t('demo.gallery.playTrack')}><button type="button" aria-label={t('demo.gallery.playTrack')} data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} style={{ backgroundColor: accent }} className="w-9 h-9 rounded-full wc-media-play-btn text-white flex items-center justify-center cursor-pointer">
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                </button></Tooltip>
                <Tooltip label={t('shared.shortcutNext')}><button type="button" aria-label={t('shared.shortcutNext')} data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer">
                  <SkipForward className="w-4 h-4 fill-current" />
                </button></Tooltip>
                <Tooltip label={t('demo.gallery.repeatOneTitle')}><button type="button" aria-label={t('demo.gallery.repeatOneTitle')} data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="w-7 h-7 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer text-zinc-400 hover:text-white">
                  <Repeat1 className="w-3.5 h-3.5" />
                </button></Tooltip>
                <Tooltip label={t('demo.gallery.lyricsTitle')}><button type="button" aria-label={t('demo.gallery.lyricsAria')} data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer">
                  <Quote className="w-3.5 h-3.5" />
                </button></Tooltip>
              </div>
            </div>
          ))}
          <div className="flex items-center gap-4">
            <StateLabel>{t('demo.gallery.stateDisabled')}</StateLabel>
            <div className="flex items-center gap-3">
              <Tooltip label={t('shared.shortcutPrevious')}><button type="button" disabled aria-label={t('shared.shortcutPrevious')} className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 disabled:opacity-40 cursor-not-allowed">
                <SkipBack className="w-4 h-4 fill-current" />
              </button></Tooltip>
              <Tooltip label={t('demo.gallery.playTrack')}><button type="button" disabled aria-label={t('demo.gallery.playTrack')} className="w-9 h-9 rounded-full wc-media-play-btn disabled:opacity-40 text-white flex items-center justify-center cursor-not-allowed">
                <Play className="w-4 h-4 fill-white ml-0.5" />
              </button></Tooltip>
              <Tooltip label={t('shared.shortcutNext')}><button type="button" disabled aria-label={t('shared.shortcutNext')} className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 disabled:opacity-40 cursor-not-allowed">
                <SkipForward className="w-4 h-4 fill-current" />
              </button></Tooltip>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <StateLabel>{t('demo.gallery.stateLoading')}</StateLabel>
            <div className="flex items-center gap-3">
              <Tooltip label={t('demo.gallery.streamLoading')}><button type="button" disabled aria-label={t('demo.gallery.streamLoading')} aria-busy="true" className="w-9 h-9 rounded-full wc-media-play-btn disabled:opacity-70 text-white flex items-center justify-center" style={{ backgroundColor: accent }}>
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              </button></Tooltip>
              <span className="text-[11px] text-[color:var(--text-muted)]">{t('demo.gallery.streamLoadingHint')}</span>
            </div>
          </div>
        </Section>

        {/* 2. Кнопка мини-плеера */}
        <Section id="miniplayer-button" title={t('demo.gallery.secMiniplayerTitle')} hint={t('demo.gallery.secMiniplayerHint')}>
          <div className="flex flex-wrap items-center gap-8">
            {([
              { note: t('demo.gallery.stateDefault'), force: undefined },
              { note: 'Hover', force: 'hover' },
              { note: 'Focus', force: 'focus' },
            ] as const).map(({ note, force }) => (
              <div key={note} className="flex flex-col items-center gap-2">
                <Tooltip label={t('demo.gallery.miniplayerMode')}><button
                  type="button"
                 
                  aria-label={t('demo.gallery.miniplayerMode')}
                  data-force-hover={force === 'hover' || undefined}
                  data-force-focus={force === 'focus' || undefined}
                  className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button></Tooltip>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">{note}</span>
              </div>
            ))}
            <div className="flex flex-col items-center gap-2">
              <Tooltip label={t('demo.gallery.miniplayerMode')} forceOpen>
                <button type="button" aria-label={t('demo.gallery.miniplayerMode')} className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer">
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--text-muted)] mt-6">{t('demo.gallery.withTooltip')}</span>
            </div>
          </div>
        </Section>

        {/* 3. Строки треков */}
        <Section id="track-rows" title={t('demo.gallery.secTrackRowsTitle')} hint={t('demo.gallery.secTrackRowsHint')}>
          <TrackList
            rows={DEMO_ROWS}
            currentTrackId={DEMO_TRACKS[0].id}
            isPlaying
            likedSet={new Set([DEMO_TRACKS[0].id, DEMO_TRACKS[1].id])}
            repostedSet={new Set([DEMO_TRACKS[2].id])}
            density="comfortable"
            accentColor={accent}
            onPlayTrack={noop}
            onTogglePlayPause={noop}
            onToggleLike={noop}
            onToggleRepost={noop}
            onAddToQueue={noop}
          />
          <div className="max-w-[560px] space-y-1.5">
            <TrackRowReplica track={DEMO_TRACKS[3]} force="hover" note="Hover" />
            <TrackRowReplica track={DEMO_TRACKS[3]} force="focus" note="Focus" />
          </div>
          <details className="group">
            <summary className="text-[11px] text-[color:var(--text-muted)] cursor-pointer select-none">{t('demo.gallery.compactDensity')}</summary>
            <div className="mt-2">
              <TrackList
                rows={DEMO_ROWS.slice(0, 3)}
                currentTrackId={DEMO_TRACKS[0].id}
                isPlaying={false}
                likedSet={new Set([DEMO_TRACKS[0].id])}
                density="compact"
                accentColor={accent}
                onPlayTrack={noop}
                onTogglePlayPause={noop}
                onToggleLike={noop}
                onAddToQueue={noop}
              />
            </div>
          </details>
        </Section>

        {/* Герой страницы (этапы 2-3): стекло + обложка */}
        <Section id="page-hero" title={t('demo.gallery.secPageHeroTitle')} hint={t('demo.gallery.secPageHeroHint')}>
          <div className="flex flex-col gap-6">
          <PageHero
            cover={(
              <div className="w-[10.5rem] h-[10.5rem] rounded-[var(--radius-panel)] overflow-hidden shrink-0 border border-white/10 bg-zinc-800 shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
                <ArtworkImage src={getHighResArtwork(DEMO_TRACKS[0].artwork_url)} alt="" fallbackText={DEMO_TRACKS[0].title} className="w-full h-full object-cover" />
              </div>
            )}
            kicker={t('library.heroPlaylistKicker')}
            title={DEMO_TRACKS[0].title}
            meta="128 · 42:17"
            onPlayAll={noop}
            playAllLabel={t('library.listenAll')}
            onShuffle={noop}
            shuffleLabel={t('library.shuffle')}
          />
          <PageHero
            compact
            cover={(
              <div className="w-[5.5rem] h-[5.5rem] rounded-[var(--radius-panel)] overflow-hidden shrink-0 border border-white/10 bg-zinc-800 shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
                <ArtworkImage src={getHighResArtwork(DEMO_TRACKS[1].artwork_url)} alt="" fallbackText={DEMO_TRACKS[1].title} className="w-full h-full object-cover" />
              </div>
            )}
            kicker={t('library.heroPlaylistKicker')}
            title={DEMO_TRACKS[1].title}
            meta="128 · 42:17"
            onPlayAll={noop}
            playAllLabel={t('library.listenAll')}
            onShuffle={noop}
            shuffleLabel={t('library.shuffle')}
          />
          </div>
        </Section>

        {/* 4. Карточка трека и волны */}
        <Section id="track-cards" title={t('demo.gallery.secTrackCardsTitle')} hint={t('demo.gallery.secTrackCardsHint')}>
          <div className="flex flex-wrap gap-4">
            <WaveContinueCard track={DEMO_TRACKS[0]} />
            <WaveContinueCard track={DEMO_TRACKS[1]} hovered />
            <DiscoverCard title={t('demo.gallery.discoverCardTitle1')} subtitle={t('demo.gallery.mixTracks', { count: 24 })} />
            <DiscoverCard title="Deep Focus & Late Coding" subtitle={t('demo.gallery.mixTracks', { count: 31 })} hovered />
          </div>
        </Section>

        {/* 5. Плитка плейлиста */}
        <Section id="playlist-tiles" title={t('demo.gallery.secPlaylistTilesTitle')} hint={t('demo.gallery.secPlaylistTilesHint')}>
          <div className="grid grid-cols-6 gap-2 max-w-[460px]">
            <PlaylistTileReplica title={DEMO_PLAYLISTS[0].title} />
            <PlaylistTileReplica title={DEMO_PLAYLISTS[0].title} active />
            <PlaylistTileReplica title={DEMO_PLAYLISTS[0].title} force="hover" />
            <PlaylistTileReplica title={DEMO_PLAYLISTS[0].title} force="focus" />
            <PlaylistTileReplica title={t('demo.gallery.noCover')} noCover />
            <PlaylistTileReplica title={t('demo.gallery.noCoverActive')} noCover active />
          </div>
        </Section>

        {/* 6. Чипы жанров */}
        <Section id="genre-chips" title={t('demo.gallery.secGenreChipsTitle')} hint={t('demo.gallery.secGenreChipsHint')}>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={`${waveChipClass(false, false)} gallery-chip`}>Phonk</button>
            <button type="button" className={`${waveChipClass(false, false)} gallery-chip`} data-force-hover="">Wave</button>
            <button type="button" className={`${waveChipClass(true, false)} gallery-chip`} style={waveChipStyle(true, accent)} aria-pressed="true">Ambient</button>
            <Tooltip label={t('demo.gallery.maxGenres')}><button aria-label={t('demo.gallery.maxGenres')} type="button" className={`${waveChipClass(false, true)} gallery-chip`} disabled>Drill</button></Tooltip>
            <button type="button" className={`${waveChipClass(false, false)} gallery-chip`} data-force-focus="">Lo-Fi</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 h-7 pl-3 pr-1.5 rounded-full text-[11px] font-semibold text-white border" style={{ background: `color-mix(in srgb, ${accent} 30%, transparent)`, borderColor: `color-mix(in srgb, ${accent} 60%, transparent)` }}>
              Phonk
              <button type="button" aria-label={t('demo.gallery.removeGenreChip', { genre: 'Phonk' })} className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </span>
            <span className="text-[10px] text-[color:var(--text-muted)] tabular-nums">{t('demo.gallery.ofCount', { current: 1, total: 8 })}</span>
          </div>
        </Section>

        {/* 7. Переключатель */}
        <Section id="toggles" title={t('demo.gallery.secTogglesTitle')} hint={t('demo.gallery.secTogglesHint')}>
          <div className="flex flex-wrap items-center gap-8">
            <div className="flex items-center gap-2"><Toggle on={toggleA} onChange={setToggleA} label={t('demo.gallery.toggleOnLabel')} accent={accent} /><span className="text-xs text-zinc-400">{t('demo.gallery.toggleOnText')}</span></div>
            <div className="flex items-center gap-2"><Toggle on={toggleB} onChange={setToggleB} label={t('demo.gallery.toggleOffLabel')} accent={accent} /><span className="text-xs text-zinc-400">{t('demo.gallery.toggleOffText')}</span></div>
            <div className="flex items-center gap-2"><span data-force-focus="" className="inline-flex rounded-full"><Toggle on={toggleA} onChange={setToggleA} label={t('demo.gallery.toggleFocusLabel')} accent={accent} /></span><span className="text-xs text-zinc-400">{t('demo.gallery.toggleFocusText')}</span></div>
            <div className="flex items-center gap-2"><Toggle on={false} onChange={noop} label={t('demo.gallery.toggleDisabledLabel')} accent={accent} disabled /><span className="text-xs text-zinc-400">{t('demo.gallery.toggleDisabledText')}</span></div>
          </div>
        </Section>

        {/* 8. Поле ввода */}
        <Section id="inputs" title={t('demo.gallery.secInputsTitle')} hint={t('demo.gallery.secInputsHint')}>
          <div className="max-w-md space-y-3">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 z-10 pointer-events-none" />
              <input type="text" readOnly value="kaito northside" aria-label={t('demo.gallery.searchAria')} className="wc-search-input w-full h-8 pl-9 pr-3.5 rounded-full outline-none text-xs" />
            </div>
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 z-10 pointer-events-none" />
              <input type="text" readOnly value="" placeholder={t('common.searchPlaceholder')} aria-label={t('demo.gallery.searchFocusAria')} data-force-focus="" className="wc-search-input w-full h-8 pl-9 pr-3.5 rounded-full text-xs" />
            </div>
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[color:var(--text-muted)] absolute left-3 z-10 pointer-events-none" />
              <input type="text" readOnly disabled placeholder={t('demo.gallery.searchUnavailable')} aria-label={t('demo.gallery.searchUnavailable')} className="wc-search-input w-full h-8 pl-9 pr-3.5 rounded-full outline-none text-xs opacity-40 cursor-not-allowed" />
            </div>
            <div>
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-rose-400 absolute left-3 z-10 pointer-events-none" />
                <input type="text" readOnly value={t('demo.gallery.invalidProfileLink')} aria-label={t('demo.gallery.profileLinkAria')} aria-invalid="true" className="wc-search-input w-full h-8 pl-9 pr-3.5 rounded-full text-xs border-rose-500/60" />
              </div>
              <p role="alert" className="mt-1.5 text-[11px] text-rose-400">{t('demo.gallery.profileLinkError')}</p>
            </div>
          </div>
        </Section>

        {/* 9. Карточка настроек */}
        <Section id="settings-cards" title={t('demo.gallery.secSettingsCardsTitle')} hint={t('demo.gallery.secSettingsCardsHint')}>
          <div className="max-w-xl">
            <SettingsCard title={t('demo.gallery.playbackCardTitle')} Icon={SlidersHorizontal} accent={accent} aside={<span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--text-muted)]">{t('demo.gallery.demoBadge')}</span>}>
              <div className="flex items-center justify-between gap-6 px-4 py-3 min-h-[3.5rem]">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-zinc-100 leading-snug">{t('demo.gallery.demoToggleA')}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{t('demo.gallery.demoToggleAHint')}</p>
                </div>
                <Toggle on={toggleA} onChange={setToggleA} label={t('demo.gallery.demoToggleA')} accent={accent} />
              </div>
              <div className="flex items-center justify-between gap-6 px-4 py-3 min-h-[3.5rem]">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-zinc-100 leading-snug">{t('demo.gallery.demoToggleB')}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{t('demo.gallery.demoToggleBHint')}</p>
                </div>
                <Toggle on={toggleB} onChange={setToggleB} label={t('demo.gallery.demoToggleB')} accent={accent} />
              </div>
            </SettingsCard>
          </div>
        </Section>

        {/* Навигация: единая строка сайдбара и подменю настроек (фикс этап 4) */}
        <Section id="nav-rows" title={t('demo.gallery.secNavRowsTitle')} hint={t('demo.gallery.secNavRowsHint')}>
          <div className="flex flex-wrap items-start gap-6">
            <div className="w-64 glass rounded-[var(--radius-panel)] p-2 space-y-1">
              <SectionLabel className="px-2 pt-1.5 pb-1.5">{t('library.albumsSection')}</SectionLabel>
              <NavRow active icon={<AudioWaveform className="w-4 h-4" />}>{t('common.myWave')}</NavRow>
              <NavRow
                icon={<Heart className="w-4 h-4" />}
                trailing={<span className="sidebar-likes-chip text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-400">128</span>}
              >
                {t('common.myLikes')}
              </NavRow>
              <NavRow icon={<Compass className="w-4 h-4" />}>{t('common.subscriptionFeed')}</NavRow>
              <NavRow density="compact" icon={<Settings className="w-4 h-4" />}>{t('common.settings')}</NavRow>
            </div>
            <div className="w-64 glass rounded-[var(--radius-panel)] p-2 space-y-1">
              <NavRow active>{t('settings.navAppearance')}</NavRow>
              <NavRow>{t('settings.navAccount')}</NavRow>
              <NavRow disabled>{t('settings.navAbout')}</NavRow>
            </div>
          </div>
        </Section>

        {/* 10. Всплывающие меню */}
        <Section id="menus" title={t('demo.gallery.secMenusTitle')} hint={t('demo.gallery.secMenusHint')}>
          <div className="flex flex-wrap items-start gap-6">
            <div className="w-[246px] rounded-2xl glass-strong shadow-2xl p-1.5" role="group" aria-label={t('demo.gallery.actionsMenuAria')}>
              <div className="px-3 py-2 border-b border-white/10 mb-1">
                <Tooltip label={DEMO_TRACKS[0].title} className="w-full min-w-0"><p className="text-xs font-semibold text-white truncate">{DEMO_TRACKS[0].title}</p></Tooltip>
                <Tooltip label={DEMO_TRACKS[0].user?.username} className="w-full min-w-0"><p className="text-xs text-zinc-400 truncate">{DEMO_TRACKS[0].user?.username}</p></Tooltip>
              </div>
              <ItemAction label={t('demo.gallery.playTrack')} />
              <ItemAction label={t('demo.gallery.likeTrack')} hovered />
              <ItemAction label={t('demo.gallery.addToPlaylist')} />
              <ItemAction label={t('demo.gallery.openArtist')} />
              <ItemAction label={t('library.commentsButton')} />
              <ItemAction label={t('demo.gallery.removeFromPlaylist')} danger />
            </div>
            <div className="w-56 rounded-2xl glass-strong shadow-2xl p-1.5" role="group" aria-label={t('demo.gallery.sleepTimer')}>
              <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-[color:var(--text-muted)]">{t('demo.gallery.sleepTimer')}</div>
              {[15, 30, 60].map((m) => (
                <button key={m} type="button" className={`w-full h-9 px-3 rounded-xl text-left text-xs flex items-center justify-between cursor-pointer transition ${m === 30 ? 'bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] text-white' : 'text-zinc-300 hover:bg-white/5 hover:text-white'}`}>
                  {t('demo.gallery.inMinutes', { minutes: m })}
                  {m === 30 && <span className="text-[10px] text-[color:var(--text-muted)]">{t('demo.gallery.enabled')}</span>}
                </button>
              ))}
              <button type="button" className="w-full h-9 px-3 rounded-xl text-left text-xs text-zinc-300 hover:bg-white/5 hover:text-white cursor-pointer transition">{t('demo.gallery.afterCurrentTrack')}</button>
              <button type="button" className="w-full h-9 px-3 rounded-xl text-left text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer transition border-t border-white/[0.06]">{t('demo.gallery.turnOffTimer')}</button>
            </div>
          </div>
        </Section>

        {/* 11. Подсказки */}
        <Section id="tooltips" title={t('demo.gallery.secTooltipsTitle')} hint={t('demo.gallery.secTooltipsHint')}>
          <div className="flex flex-wrap items-center gap-14 pt-2 pb-4">
            <Tooltip label={t('demo.gallery.miniplayerMode')} forceOpen>
              <button type="button" aria-label={t('demo.gallery.miniplayerMode')} className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer">
                <PictureInPicture2 className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
            <Tooltip label={t('demo.gallery.queueTooltip')} side="bottom" forceOpen>
              <button type="button" aria-label={t('demo.gallery.queueTooltip')} className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer">
                <ListMusic className="w-4 h-4" />
              </button>
            </Tooltip>
            <Tooltip label={t('demo.gallery.sleepTimer')} align="end" forceOpen>
              <button type="button" aria-label={t('demo.gallery.sleepTimer')} className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer">
                <Moon className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          </div>
        </Section>

        {/* 12. Нижняя панель */}
        <Section id="player-bar" title={t('demo.gallery.secPlayerBarTitle')} hint={t('demo.gallery.secPlayerBarHint')}>
          <div className="rounded-2xl overflow-hidden border border-white/[0.08]">
            <PlayerBar
              track={DEMO_TRACKS[0]}
              waveform={waveform}
              isPlaying
              isLoadingStream={false}
              currentMs={74_000}
              durationMs={DEMO_TRACKS[0].duration ?? 194_000}
              bufferedRatio={0.55}
              volume={0.8}
              shuffle={false}
              repeat="off"
              isLiked
              isReposted={false}
              queueCount={3}
              showQueue={false}
              accentColor={accent}
              onTogglePlay={noop}
              onNext={noop}
              onPrev={noop}
              onSeek={noop}
              onVolumeChange={noop}
              onToggleShuffle={noop}
              onCycleRepeat={noop}
              onToggleLike={noop}
              onToggleRepost={noop}
              onAddToPlaylist={noop}
              onToggleQueue={noop}
              onOpenNowPlaying={noop}
              onEnterMiniPlayer={noop}
              onOpenLyrics={noop}
              onSetSleepTimer={noop}
              sleepSetting={30}
              sleepRemainingMs={25 * 60 * 1000}
            />
          </div>
          <div className="rounded-2xl overflow-hidden border border-white/[0.08]">
            <PlayerBar
              track={null}
              waveform={null}
              isPlaying={false}
              isLoadingStream={false}
              currentMs={0}
              durationMs={0}
              bufferedRatio={0}
              volume={0.8}
              shuffle={false}
              repeat="off"
              isLiked={false}
              isReposted={false}
              queueCount={0}
              showQueue={false}
              accentColor={accent}
              onTogglePlay={noop}
              onNext={noop}
              onPrev={noop}
              onSeek={noop}
              onVolumeChange={noop}
              onToggleShuffle={noop}
              onCycleRepeat={noop}
              onToggleLike={noop}
              onToggleRepost={noop}
              onAddToPlaylist={noop}
              onToggleQueue={noop}
              onOpenNowPlaying={noop}
              onEnterMiniPlayer={noop}
              onStartMyWave={noop}
            />
          </div>
        </Section>

        {/* 13. Большой плеер */}
        <Section id="big-player" title={t('demo.gallery.secBigPlayerTitle')} hint={t('demo.gallery.secBigPlayerHint')}>
          <div className="relative h-[620px] overflow-hidden rounded-2xl border border-white/[0.08]" style={{ background: 'var(--bg-base)' }}>
            <div style={{ width: '172%', height: '172%', transform: 'scale(0.58)', transformOrigin: 'top left' }}>
              <ImmersiveNowPlaying
                track={DEMO_TRACKS[0]}
                waveform={waveform}
                isPlaying
                currentMs={74_000}
                durationMs={DEMO_TRACKS[0].duration ?? 194_000}
                bufferedRatio={0.55}
                volume={0.8}
                shuffle={false}
                repeat="off"
                isLiked
                isReposted={false}
                accentColor={accent}
                lyrics={null}
                lyricsLoading={false}
                onClose={noop}
                onTogglePlay={noop}
                onNext={noop}
                onPrev={noop}
                onSeek={noop}
                onVolumeChange={noop}
                onToggleShuffle={noop}
                onCycleRepeat={noop}
                onDislike={noop}
                onToggleLike={noop}
                onToggleRepost={noop}
                onAddToPlaylist={noop}
                onAddToQueue={noop}
              />
            </div>
          </div>
        </Section>

        {/* 14. Панель очереди */}
        <Section id="queue" title={t('demo.gallery.secQueueTitle')} hint={t('demo.gallery.secQueueHint')}>
          <div className="flex h-[560px] overflow-hidden rounded-2xl border border-white/[0.08]" style={{ background: 'var(--bg-base)' }}>
            <QueueDrawer
              open
              queue={QUEUE_TRACKS}
              currentIndex={1}
              accentColor={accent}
              isPlaying
              likedSet={new Set([QUEUE_TRACKS[0].id])}
              repostedSet={new Set()}
              onSelectIndex={noop}
              onTogglePlay={noop}
              onRemoveIndex={noop}
              onMove={noop}
              onPlayNext={noop}
              onClearUpcoming={noop}
              onClose={noop}
              onLike={noop}
              onRepost={noop}
              onDislike={noop}
              onPlaylist={noop}
              onArtist={noop}
              onLyrics={noop}
            />
          </div>
          <div className="flex h-[320px] overflow-hidden rounded-2xl border border-white/[0.08]" style={{ background: 'var(--bg-base)' }}>
            <QueueDrawer
              open
              queue={[]}
              currentIndex={-1}
              accentColor={accent}
              isPlaying={false}
              likedSet={new Set()}
              repostedSet={new Set()}
              onSelectIndex={noop}
              onTogglePlay={noop}
              onRemoveIndex={noop}
              onMove={noop}
              onPlayNext={noop}
              onClearUpcoming={noop}
              onClose={noop}
              onLike={noop}
              onRepost={noop}
              onDislike={noop}
              onPlaylist={noop}
              onArtist={noop}
              onLyrics={noop}
              onStartWave={noop}
            />
          </div>
        </Section>

        {/* 15. Аватар и обложка */}
        <Section id="artworks" title={t('demo.gallery.secArtworksTitle')} hint={t('demo.gallery.secArtworksHint')}>
          <div className="flex flex-wrap items-end gap-8">
            <div className="flex flex-col items-center gap-2">
              <ArtworkImage src={DEMO_TRACKS[0].artwork_url ?? null} alt={t('demo.gallery.artworkAlt')} fallbackText={DEMO_TRACKS[0].title} className="w-24 h-24 rounded-2xl bg-zinc-800 border border-white/10" />
              <span className="text-[10px] text-[color:var(--text-muted)]">{t('demo.gallery.cover')}</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <ArtworkImage src={null} alt={t('demo.gallery.artworkAlt')} fallbackText={DEMO_TRACKS[1].title} className="w-24 h-24 rounded-2xl border border-white/10" />
              <span className="text-[10px] text-[color:var(--text-muted)]">{t('demo.gallery.coverPlaceholder')}</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <ArtworkImage src={DEMO_USER.avatar_url ?? null} alt={t('demo.gallery.avatarAlt')} fallbackText={DEMO_USER.full_name ?? DEMO_USER.username} className="w-20 h-20 rounded-full bg-zinc-800 border border-white/10" />
              <span className="text-[10px] text-[color:var(--text-muted)]">{t('demo.gallery.avatar')}</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <ArtworkImage src={null} alt={t('demo.gallery.avatarAlt')} fallbackText={DEMO_USER.full_name ?? DEMO_USER.username} className="w-20 h-20 rounded-full border border-white/10" />
              <span className="text-[10px] text-[color:var(--text-muted)]">{t('demo.gallery.avatarPlaceholder')}</span>
            </div>
          </div>
        </Section>

        {/* 16. Ошибка */}
        <Section id="errors" title={t('demo.gallery.secErrorsTitle')} hint={t('demo.gallery.secErrorsHint')}>
          <div className="flex flex-wrap items-start gap-4">
            <div role="status" className="px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl wc-glass bg-zinc-900/95 border-white/15 text-zinc-100">
              {t('demo.gallery.toastUpdateDownloaded')}
            </div>
            <div role="alert" className="px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl wc-glass bg-[color-mix(in_srgb,var(--wc-danger)_16%,#16090c)] border-[color-mix(in_srgb,var(--wc-danger)_40%,transparent)] text-[color-mix(in_srgb,var(--wc-danger)_75%,white)]">
              {t('demo.gallery.toastSessionExpired')}
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-rose-300">
            <Trash2 className="w-3.5 h-3.5" />
            {t('demo.gallery.dangerActionsNote')}
          </div>
        </Section>

        {/* 17. Пустое состояние */}
        <Section id="empty-states" title={t('demo.gallery.secEmptyStatesTitle')} hint={t('demo.gallery.secEmptyStatesHint')}>
          <div className="max-w-2xl">
            <TrackList
              rows={[]}
              isPlaying={false}
              likedSet={new Set()}
              accentColor={accent}
              emptyTitle={t('demo.gallery.emptySimilarTitle')}
              emptySubtitle={t('demo.gallery.emptySimilarSubtitle')}
              emptyActionLabel={t('demo.gallery.emptyWaveAction')}
              onEmptyAction={noop}
              onPlayTrack={noop}
              onTogglePlayPause={noop}
              onToggleLike={noop}
              onAddToQueue={noop}
            />
          </div>
          <p className="text-xs text-[color:var(--text-muted)] text-center py-4 max-w-md mx-auto">{t('demo.gallery.emptySearchFunk')}</p>
          <noscript>
            <p className="text-xs text-rose-400">{t('demo.gallery.galleryRequiresJs')}</p>
          </noscript>
        </Section>

        <Section id="verify-card" title={t('main.verifyTitle')} hint={t('main.verifyWaiting')}>
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">waiting</p>
              <VerifyCard inline open phase="waiting" uiScale={1} suppressed onCancel={noop} onRefresh={noop} onChangeProxy={noop} />
            </div>
            <div>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">error</p>
              <VerifyCard inline open phase="error" uiScale={1} suppressed onCancel={noop} onRefresh={noop} onChangeProxy={noop} />
            </div>
          </div>
          <p className="text-[11px] leading-snug text-[color:var(--text-muted)]">{t('main.verifyError')}</p>
        </Section>

        <Section id="studio-upload" title={t('library.uploadTrack')} hint={t('library.uploadDropTitle')}>
          <div className="flex h-[640px]">
            <StudioUploadPage signedIn onSignIn={noop} />
          </div>
        </Section>

        <footer className="pt-2 pb-8 text-center text-[10px] text-zinc-700">
          {t('demo.gallery.footer', { year: new Date(FROZEN_NOW).getUTCFullYear() })}
        </footer>
      </div>
    </div>
  );
};
