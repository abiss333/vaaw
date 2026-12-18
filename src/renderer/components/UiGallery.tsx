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
  ListMusic,
  Moon,
  PictureInPicture2,
  Play,
  Quote,
  Repeat1,
  Search,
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
import { TrackList } from './TrackList';
import { PlayerBar } from './PlayerBar';
import { ImmersiveNowPlaying } from './ImmersiveNowPlaying';
import { QueueDrawer } from './QueueDrawer';
import { ArtworkImage } from './ArtworkImage';
import { Toggle } from './Toggle';
import { Tooltip } from './Tooltip';
import { Card as SettingsCard } from './ImmersiveSettings';
import { waveChipClass, waveChipStyle } from './WaveInterestsPicker';

const ACCENT = '#ff5500';
const noop = () => undefined;

const FROZEN_NOW = Date.UTC(2026, 11, 17, 15, 0, 0);

const Section: React.FC<{ id: string; title: string; hint?: string; children: React.ReactNode }> = ({ id, title, hint, children }) => (
  <section data-gallery-section={id} id={`section-${id}`} className="rounded-3xl border border-white/[0.07] bg-white/[0.02] p-5 sm:p-6 space-y-4">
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
  const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
  return (
    <div
      role="button"
      tabIndex={-1}
      aria-label={`${track.title} — ${note}`}
      data-force-hover={force === 'hover' || undefined}
      data-force-focus={force === 'focus' || undefined}
      className="track-row-opt wc-track-row wc-row-border @container group flex items-center gap-3 px-3 py-2 rounded-xl border transition select-none cursor-pointer"
    >
      <div className="track-row-art relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-800 border border-white/[0.08]">
        <ArtworkImage src={art} alt="" fallbackText={track.title} className="w-full h-full" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-zinc-100 truncate">{track.title}</div>
        <div className="text-[11px] text-[color:var(--text-muted)] truncate mt-0.5">{track.user?.username}</div>
      </div>
      <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--text-muted)] w-16 text-center">{note}</span>
    </div>
  );
};

/** Реплика сетки обложки «продолжить прослушивание» из ImmersiveWave (кнопка-карточка трека). */
const WaveContinueCard: React.FC<{ track: ScTrack; hovered?: boolean }> = ({ track, hovered }) => {
  const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
  return (
    <button
      type="button"
      data-force-hover={hovered || undefined}
      className="group text-left flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-[var(--bg-elevated)] hover:border-white/[0.14] p-4 transition cursor-pointer w-[340px]"
    >
      <ArtworkImage src={art} alt="" fallbackText={track.title} className="w-16 h-16 rounded-xl shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold text-zinc-100 truncate">{track.title}</span>
        <span className="block mt-0.5 text-[12px] text-[color:var(--text-muted)] truncate">{track.user?.username}</span>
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
    className="group p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] border wc-row-border text-left transition cursor-pointer w-[190px]"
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
    <div className="text-xs font-semibold text-white truncate">{title}</div>
    <div className="text-[11px] text-zinc-400 truncate mt-0.5">{subtitle}</div>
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
            <h1 className="text-2xl font-extrabold tracking-tight text-white">Галерея компонентов</h1>
            <span className="h-6 px-2.5 inline-flex items-center rounded-full border border-amber-400/40 bg-amber-400/10 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">
              dev · demo
            </span>
          </div>
          <p className="text-xs text-[color:var(--text-muted)] max-w-2xl leading-relaxed">
            Скрытая страница дизайн-системы для автоматических визуальных тестов. Только демонстрационные данные —
            без реального аккаунта и без токенов. В релизной сборке маршрут <code className="text-zinc-400">/#/ui-gallery</code> отсутствует.
            Состояния наведения и фокуса заданы атрибутами <code className="text-zinc-400">data-force-hover</code> / <code className="text-zinc-400">data-force-focus</code>.
          </p>
        </header>

        {/* 1. Кнопки плеера */}
        <Section id="player-buttons" title="Кнопки плеера (включая Play)" hint="Транспорт и инструменты из нижней панели: wc-media-btn и wc-media-play-btn.">
          {([
            { note: 'Обычное', force: undefined },
            { note: 'Hover', force: 'hover' },
            { note: 'Active', force: 'active' },
            { note: 'Focus', force: 'focus' },
          ] as const).map(({ note, force }) => (
            <div key={note} className="flex items-center gap-4">
              <StateLabel>{note}</StateLabel>
              <div className="flex items-center gap-3">
                <button type="button" title="Перемешать" aria-label="Перемешать" data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="w-7 h-7 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer text-zinc-400 hover:text-white">
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
                <button type="button" title="Предыдущий трек" aria-label="Предыдущий трек" data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer">
                  <SkipBack className="w-4 h-4 fill-current" />
                </button>
                <button type="button" title="Воспроизвести" aria-label="Воспроизвести" data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} style={{ backgroundColor: accent }} className="w-9 h-9 rounded-full wc-media-play-btn text-white flex items-center justify-center cursor-pointer">
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                </button>
                <button type="button" title="Следующий трек" aria-label="Следующий трек" data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer">
                  <SkipForward className="w-4 h-4 fill-current" />
                </button>
                <button type="button" title="Повтор: один трек" aria-label="Повтор: один трек" data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="w-7 h-7 rounded-lg wc-media-btn flex items-center justify-center cursor-pointer text-zinc-400 hover:text-white">
                  <Repeat1 className="w-3.5 h-3.5" />
                </button>
                <button type="button" title="Текст песни / описание" aria-label="Текст песни или описание" data-force-hover={force === 'hover' || undefined} data-force-active={force === 'active' || undefined} data-force-focus={force === 'focus' || undefined} className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer">
                  <Quote className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
          <div className="flex items-center gap-4">
            <StateLabel>Отключено</StateLabel>
            <div className="flex items-center gap-3">
              <button type="button" disabled title="Предыдущий трек" aria-label="Предыдущий трек" className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 disabled:opacity-40 cursor-not-allowed">
                <SkipBack className="w-4 h-4 fill-current" />
              </button>
              <button type="button" disabled title="Воспроизвести" aria-label="Воспроизвести" className="w-9 h-9 rounded-full wc-media-play-btn disabled:opacity-40 text-white flex items-center justify-center cursor-not-allowed">
                <Play className="w-4 h-4 fill-white ml-0.5" />
              </button>
              <button type="button" disabled title="Следующий трек" aria-label="Следующий трек" className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 disabled:opacity-40 cursor-not-allowed">
                <SkipForward className="w-4 h-4 fill-current" />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <StateLabel>Загрузка</StateLabel>
            <div className="flex items-center gap-3">
              <button type="button" disabled title="Загрузка потока" aria-label="Загрузка потока" aria-busy="true" className="w-9 h-9 rounded-full wc-media-play-btn disabled:opacity-70 text-white flex items-center justify-center" style={{ backgroundColor: accent }}>
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              </button>
              <span className="text-[11px] text-[color:var(--text-muted)]">Поток готовится — кнопка Play неактивна с индикатором загрузки.</span>
            </div>
          </div>
        </Section>

        {/* 2. Кнопка мини-плеера */}
        <Section id="miniplayer-button" title="Кнопка «Режим мини-плеера»" hint="Тот же компонент и классы, что в правом кластере нижней панели.">
          <div className="flex flex-wrap items-center gap-8">
            {([
              { note: 'Обычное', force: undefined },
              { note: 'Hover', force: 'hover' },
              { note: 'Focus', force: 'focus' },
            ] as const).map(({ note, force }) => (
              <div key={note} className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  title="Режим мини-плеера"
                  aria-label="Режим мини-плеера"
                  data-force-hover={force === 'hover' || undefined}
                  data-force-focus={force === 'focus' || undefined}
                  className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">{note}</span>
              </div>
            ))}
            <div className="flex flex-col items-center gap-2">
              <Tooltip label="Режим мини-плеера" forceOpen>
                <button type="button" title="" aria-label="Режим мини-плеера" className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer">
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                </button>
              </Tooltip>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--text-muted)] mt-6">С подсказкой</span>
            </div>
          </div>
        </Section>

        {/* 3. Строки треков */}
        <Section id="track-rows" title="Строка трека" hint="Настоящий TrackList: обычный, играет (первая строка), лайкнут (вторая и третья). Ниже — принудительные hover/focus.">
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
            <summary className="text-[11px] text-[color:var(--text-muted)] cursor-pointer select-none">Компактная плотность (compact)</summary>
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

        {/* 4. Карточка трека и волны */}
        <Section id="track-cards" title="Карточка трека и волны" hint="Карточка «продолжить прослушивание» из Моей волны и карточка подборки из рекомендаций.">
          <div className="flex flex-wrap gap-4">
            <WaveContinueCard track={DEMO_TRACKS[0]} />
            <WaveContinueCard track={DEMO_TRACKS[1]} hovered />
            <DiscoverCard title="Ночная Москва / Wave & Phonk" subtitle="Микс · 24 трека" />
            <DiscoverCard title="Deep Focus & Late Coding" subtitle="Микс · 31 трек" hovered />
          </div>
        </Section>

        {/* 5. Плитка плейлиста */}
        <Section id="playlist-tiles" title="Плитка плейлиста (сайдбар)" hint="Обычная, активная, hover, focus и плитка без обложки.">
          <div className="grid grid-cols-6 gap-2 max-w-[460px]">
            <PlaylistTileReplica title={DEMO_PLAYLISTS[0].title} />
            <PlaylistTileReplica title={DEMO_PLAYLISTS[0].title} active />
            <PlaylistTileReplica title={DEMO_PLAYLISTS[0].title} force="hover" />
            <PlaylistTileReplica title={DEMO_PLAYLISTS[0].title} force="focus" />
            <PlaylistTileReplica title="Без обложки" noCover />
            <PlaylistTileReplica title="Без обложки, активна" noCover active />
          </div>
        </Section>

        {/* 6. Чипы жанров */}
        <Section id="genre-chips" title="Чипы жанров и настроения" hint="Те же классы, что у WaveInterestsPicker.">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={`${waveChipClass(false, false)} gallery-chip`}>Phonk</button>
            <button type="button" className={`${waveChipClass(false, false)} gallery-chip`} data-force-hover="">Wave</button>
            <button type="button" className={`${waveChipClass(true, false)} gallery-chip`} style={waveChipStyle(true, accent)} aria-pressed="true">Ambient</button>
            <button aria-label="Можно выбрать не больше 5 жанров" type="button" className={`${waveChipClass(false, true)} gallery-chip`} disabled title="Можно выбрать не больше 5 жанров">Drill</button>
            <button type="button" className={`${waveChipClass(false, false)} gallery-chip`} data-force-focus="">Lo-Fi</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 h-7 pl-3 pr-1.5 rounded-full text-[11px] font-semibold text-white border" style={{ background: `color-mix(in srgb, ${accent} 30%, transparent)`, borderColor: `color-mix(in srgb, ${accent} 60%, transparent)` }}>
              Phonk
              <button type="button" aria-label="Убрать Phonk" className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </span>
            <span className="text-[10px] text-[color:var(--text-muted)] tabular-nums">1 из 8</span>
          </div>
        </Section>

        {/* 7. Переключатель */}
        <Section id="toggles" title="Переключатель (switch)" hint="Включён / выключен / фокус / отключён.">
          <div className="flex flex-wrap items-center gap-8">
            <div className="flex items-center gap-2"><Toggle on={toggleA} onChange={setToggleA} label="Включённый переключатель" accent={accent} /><span className="text-xs text-zinc-400">Включён</span></div>
            <div className="flex items-center gap-2"><Toggle on={toggleB} onChange={setToggleB} label="Выключенный переключатель" accent={accent} /><span className="text-xs text-zinc-400">Выключен</span></div>
            <div className="flex items-center gap-2"><span data-force-focus="" className="inline-flex rounded-full"><Toggle on={toggleA} onChange={setToggleA} label="Переключатель в фокусе" accent={accent} /></span><span className="text-xs text-zinc-400">Фокус</span></div>
            <div className="flex items-center gap-2"><Toggle on={false} onChange={noop} label="Отключённый переключатель" accent={accent} disabled /><span className="text-xs text-zinc-400">Отключён</span></div>
          </div>
        </Section>

        {/* 8. Поле ввода */}
        <Section id="inputs" title="Поле ввода" hint="Поисковое поле заголовка: обычное, фокус, отключено, ошибка.">
          <div className="max-w-md space-y-3">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 pointer-events-none" />
              <input type="text" readOnly value="kaito northside" aria-label="Поиск" className="wc-search-input w-full h-8 pl-9 pr-3.5 rounded-full outline-none text-xs" />
            </div>
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 pointer-events-none" />
              <input type="text" readOnly value="" placeholder="Поиск артистов, треков, альбомов, плейлистов…" aria-label="Поиск (фокус)" data-force-focus="" className="wc-search-input w-full h-8 pl-9 pr-3.5 rounded-full text-xs" />
            </div>
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[color:var(--text-muted)] absolute left-3 pointer-events-none" />
              <input type="text" readOnly disabled placeholder="Поиск недоступен" aria-label="Поиск недоступен" className="wc-search-input w-full h-8 pl-9 pr-3.5 rounded-full outline-none text-xs opacity-40 cursor-not-allowed" />
            </div>
            <div>
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-rose-400 absolute left-3 pointer-events-none" />
                <input type="text" readOnly value="soundcloud://некорректная ссылка" aria-label="Ссылка на профиль" aria-invalid="true" className="wc-search-input w-full h-8 pl-9 pr-3.5 rounded-full text-xs border-rose-500/60" />
              </div>
              <p role="alert" className="mt-1.5 text-[11px] text-rose-400">Ссылка не распознана. Проверьте адрес и попробуйте снова.</p>
            </div>
          </div>
        </Section>

        {/* 9. Карточка настроек */}
        <Section id="settings-cards" title="Карточка настроек" hint="Настоящий SettingsCard из ImmersiveSettings: заголовок с иконкой, aside, строки с переключателями.">
          <div className="max-w-xl">
            <SettingsCard title="Воспроизведение" Icon={SlidersHorizontal} accent={accent} aside={<span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--text-muted)]">Демо</span>}>
              <div className="flex items-center justify-between gap-6 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-zinc-100 leading-snug">Качество звука</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">Приоритет стабильности над битрейтом в слабой сети</p>
                </div>
                <Toggle on={toggleA} onChange={setToggleA} label="Качество звука" accent={accent} />
              </div>
              <div className="flex items-center justify-between gap-6 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-zinc-100 leading-snug">Выравнивание громкости</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">Нормализация громкости между треками</p>
                </div>
                <Toggle on={toggleB} onChange={setToggleB} label="Выравнивание громкости" accent={accent} />
              </div>
            </SettingsCard>
          </div>
        </Section>

        {/* 10. Всплывающие меню */}
        <Section id="menus" title="Всплывающие меню" hint="Реплики стилей TrackActionMenu и меню таймера сна (статично, без портала).">
          <div className="flex flex-wrap items-start gap-6">
            <div className="w-[246px] rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] border border-white/15 shadow-2xl p-1.5" role="group" aria-label="Действия: пример трека">
              <div className="px-3 py-2 border-b border-white/10 mb-1">
                <p className="text-xs font-semibold text-white truncate">{DEMO_TRACKS[0].title}</p>
                <p className="text-xs text-zinc-400 truncate">{DEMO_TRACKS[0].user?.username}</p>
              </div>
              <ItemAction label="Воспроизвести" />
              <ItemAction label="Лайкнуть трек" hovered />
              <ItemAction label="Добавить в плейлист" />
              <ItemAction label="Открыть артиста" />
              <ItemAction label="Комментарии" />
              <ItemAction label="Удалить из плейлиста" danger />
            </div>
            <div className="w-56 rounded-2xl border border-white/12 bg-[#15151d] shadow-2xl p-1.5" role="group" aria-label="Таймер сна">
              <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-[color:var(--text-muted)]">Таймер сна</div>
              {[15, 30, 60].map((m) => (
                <button key={m} type="button" className={`w-full h-9 px-3 rounded-xl text-left text-xs flex items-center justify-between cursor-pointer transition ${m === 30 ? 'bg-[color-mix(in_srgb,var(--wc-accent)_22%,transparent)] text-white' : 'text-zinc-300 hover:bg-white/5 hover:text-white'}`}>
                  Через {m} мин
                  {m === 30 && <span className="text-[10px] text-[color:var(--text-muted)]">включён</span>}
                </button>
              ))}
              <button type="button" className="w-full h-9 px-3 rounded-xl text-left text-xs text-zinc-300 hover:bg-white/5 hover:text-white cursor-pointer transition">После окончания трека</button>
              <button type="button" className="w-full h-9 px-3 rounded-xl text-left text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer transition border-t border-white/[0.06]">Выключить таймер</button>
            </div>
          </div>
        </Section>

        {/* 11. Подсказки */}
        <Section id="tooltips" title="Подсказки (tooltip)" hint="Появляются рядом со своей кнопкой; показаны принудительно через forceOpen.">
          <div className="flex flex-wrap items-center gap-14 pt-2 pb-4">
            <Tooltip label="Режим мини-плеера" forceOpen>
              <button type="button" aria-label="Режим мини-плеера" className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer">
                <PictureInPicture2 className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
            <Tooltip label="Очередь воспроизведения" side="bottom" forceOpen>
              <button type="button" aria-label="Очередь воспроизведения" className="w-8 h-8 rounded-full wc-media-btn flex items-center justify-center text-zinc-200 hover:text-white cursor-pointer">
                <ListMusic className="w-4 h-4" />
              </button>
            </Tooltip>
            <Tooltip label="Таймер сна" align="end" forceOpen>
              <button type="button" aria-label="Таймер сна" className="h-8 w-8 rounded-lg wc-media-btn text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer">
                <Moon className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          </div>
        </Section>

        {/* 12. Нижняя панель */}
        <Section id="player-bar" title="Нижняя панель (плеер)" hint="Настоящий PlayerBar: играет трек; ниже — пустое состояние с CTA «Включить мою волну».">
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
        <Section id="big-player" title="Большой плеер (на весь экран)" hint="Настоящий ImmersiveNowPlaying в масштабированном артборде.">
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
        <Section id="queue" title="Панель очереди" hint="Настоящая QueueDrawer: очередь из пяти треков и пустое состояние с CTA.">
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
        <Section id="artworks" title="Аватар и обложка (включая запасной вариант)" hint="ArtworkImage: исходное изображение и заглушка с инициалами.">
          <div className="flex flex-wrap items-end gap-8">
            <div className="flex flex-col items-center gap-2">
              <ArtworkImage src={DEMO_TRACKS[0].artwork_url ?? null} alt="Обложка трека" fallbackText={DEMO_TRACKS[0].title} className="w-24 h-24 rounded-2xl bg-zinc-800 border border-white/10" />
              <span className="text-[10px] text-[color:var(--text-muted)]">Обложка</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <ArtworkImage src={null} alt="Обложка трека" fallbackText={DEMO_TRACKS[1].title} className="w-24 h-24 rounded-2xl border border-white/10" />
              <span className="text-[10px] text-[color:var(--text-muted)]">Обложка — заглушка</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <ArtworkImage src={DEMO_USER.avatar_url ?? null} alt="Аватар" fallbackText={DEMO_USER.full_name ?? DEMO_USER.username} className="w-20 h-20 rounded-full bg-zinc-800 border border-white/10" />
              <span className="text-[10px] text-[color:var(--text-muted)]">Аватар</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              <ArtworkImage src={null} alt="Аватар" fallbackText={DEMO_USER.full_name ?? DEMO_USER.username} className="w-20 h-20 rounded-full border border-white/10" />
              <span className="text-[10px] text-[color:var(--text-muted)]">Аватар — заглушка</span>
            </div>
          </div>
        </Section>

        {/* 16. Ошибка */}
        <Section id="errors" title="Ошибка" hint="Тосты (info/error) и сообщение валидации под полем.">
          <div className="flex flex-wrap items-start gap-4">
            <div role="status" className="px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl backdrop-blur-xl bg-zinc-900/95 border-white/15 text-zinc-100">
              Обновление Driftune 0.19.0 скачано и будет установлено при выходе
            </div>
            <div role="alert" className="px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl backdrop-blur-xl bg-[color-mix(in_srgb,var(--wc-danger)_16%,#16090c)] border-[color-mix(in_srgb,var(--wc-danger)_40%,transparent)] text-[color-mix(in_srgb,var(--wc-danger)_75%,white)]">
              Не удалось войти в SoundCloud: сессия истекла. Войдите снова через настройки.
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-rose-300">
            <Trash2 className="w-3.5 h-3.5" />
            Опасные действия (удаление из плейлиста) — розово-красным, см. меню «Действия» выше.
          </div>
        </Section>

        {/* 17. Пустое состояние */}
        <Section id="empty-states" title="Пустое состояние" hint="Настоящий TrackList без строк + CTA; пустая выдача поиска.">
          <div className="max-w-2xl">
            <TrackList
              rows={[]}
              isPlaying={false}
              likedSet={new Set()}
              accentColor={accent}
              emptyTitle="Похожие треки не найдены"
              emptySubtitle="Попробуйте другой запрос или очистите фильтры волны."
              emptyActionLabel="Включить волну"
              onEmptyAction={noop}
              onPlayTrack={noop}
              onTogglePlayPause={noop}
              onToggleLike={noop}
              onAddToQueue={noop}
            />
          </div>
          <p className="text-xs text-[color:var(--text-muted)] text-center py-4 max-w-md mx-auto">Ничего не найдено по «фанк» — проверьте написание или очистите запрос.</p>
          <noscript>
            <p className="text-xs text-rose-400">Галерея требует JavaScript.</p>
          </noscript>
        </Section>

        <footer className="pt-2 pb-8 text-center text-[10px] text-zinc-700">
          Driftune · Галерея компонентов · только dev/demo · данные: {new Date(FROZEN_NOW).getUTCFullYear()} · все треки и плейлисты вымышленные
        </footer>
      </div>
    </div>
  );
};
