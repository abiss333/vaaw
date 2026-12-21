import React, { useEffect, useRef, useState } from 'react';
import {
  Heart, Pause, Play } from 'lucide-react';
import type { UiCustomizationSettings } from '../../shared/customization';
import {
  getSurfaceTheme, hexToRgba } from '../../shared/customization';
import {
  STUDIO_BAR_COUNT,
  STUDIO_DEMO_TRACKS,
  formatClock,
  idleBarLevels,
  levelsDifferEnough,
  studioPreviewPlayer,
} from '../services/studioPreviewPlayer';
import { t } from '../../i18n';

/**
 * «Живой» мини-экран приложения в Студии кастомизации.
 * Не картинка и не макет: play/pause управляет синтезированным демо-плеером
 * (см. services/studioPreviewPlayer), полосы волны анимируются в темпе звука,
 * таймер честные. Все настройки оформления отражаются здесь теми же
 * CSS-токенами, что и в реальном интерфейсе (--bg-*, --wc-*): тема, акцент,
 * стиль волны, масштаб, плотность, обводка строк, свечение, матовое стекло
 * и плавающая боковая панель.
 */

const PREVIEW_ACTIVE_ROW = 1;

/** Статичная волна для состояния покоя (демо остановлено/пауза) — как в «настоящем» мини-плеере. */
const IDLE_LEVELS = idleBarLevels(STUDIO_BAR_COUNT);

/** Демо-обложки (CSS-градиенты, без внешних ассетов). */
const COVER_GRADIENTS = [
  'linear-gradient(135deg,#ff7a3d,#5a1fb0)',
  'linear-gradient(135deg,#22b8d4,#0b2a4a)',
  'linear-gradient(135deg,#f0386b,#2a0b3a)',
  'linear-gradient(135deg,#f5a524,#7a2a12)',
  'linear-gradient(135deg,#22c58b,#0b3a2a)',
] as const;

const splitTitle = (title: string): { song: string; artist: string } => {
  const idx = title.indexOf(' — ');
  if (idx > 0) {
    return { song: title.slice(0, idx), artist: title.slice(idx + 3) };
  }
  return { song: title, artist: '' };
};

const FONT_SCALE_ZOOM: Record<UiCustomizationSettings['fontScale'], number> = {
  compact: 0.92,
  normal: 1,
  large: 1.1,
};

export const StudioPreview: React.FC<{ value: UiCustomizationSettings }> = ({ value }) => {
  const [state, setState] = useState(() => studioPreviewPlayer.getState());
  const track = STUDIO_DEMO_TRACKS[state.trackIndex] ?? STUDIO_DEMO_TRACKS[0];

  // Подписка на состояние плеера (включая авто-переход по окончании трека)
  useEffect(() => studioPreviewPlayer.subscribe(setState), []);

  // Анимация полос от живого анализатора; вне воспроизведения — плавный спад к покою
  const levelsRef = useRef<Float32Array>(new Float32Array(STUDIO_BAR_COUNT).fill(0.08));
  const lastCommitRef = useRef<number[]>(Array.from(levelsRef.current));
  const [levels, setLevels] = useState<number[]>(() => Array.from(levelsRef.current));
  useEffect(() => {
    const smooth = levelsRef.current;
    const sample = new Float32Array(STUDIO_BAR_COUNT);
    let raf = 0;
    const tick = () => {
      // Планируем следующий кадр сразу: при скрытом окне просто ничего не делаем.
      raf = requestAnimationFrame(tick);
      if (typeof document !== 'undefined' && document.hidden) return;
      studioPreviewPlayer.sampleBars(sample);
      for (let i = 0; i < smooth.length; i += 1) {
        const target = Math.max(0.08, sample[i] * 0.95);
        smooth[i] += (target - smooth[i]) * 0.32;
      }
      // Не перерисовываем 60 fps ради нулевого диффа: коммитим только реальные изменения.
      if (levelsDifferEnough(lastCommitRef.current, smooth)) {
        const next = Array.from(smooth);
        lastCommitRef.current = next;
        setLevels(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Закрыли студию (размонтировали панель) — выключаем демо-звук
  useEffect(() => () => studioPreviewPlayer.dispose(), []);

  const previewTheme = getSurfaceTheme(value.themeMode);
  const accent = value.accentColor;
  const isPlaying = state.status === 'playing';
  const compact = value.density === 'compact';
  const zoom = FONT_SCALE_ZOOM[value.fontScale];

  const rowPadding = compact ? '6px 10px' : '10px 10px';
  const visibleTracks = STUDIO_DEMO_TRACKS.slice(0, compact ? 5 : 4);

  const progress = track.durationSec > 0 ? Math.min(1, state.elapsedSec / track.durationSec) : 0;

  // Параметры бара в духе WaveformBar: «Зеркальная» — скруглённые 3px, «Плотная» — 4px, «Линия» — низкая 2px
  const barWidth = value.waveformStyle === 'minimal' ? 2 : value.waveformStyle === 'classic' ? 4 : 3;
  const barRadius = value.waveformStyle === 'mirrored' ? 999 : 2;
  const barMinHeight = value.waveformStyle === 'minimal' ? 2 : 8;
  const barScale = value.waveformStyle === 'minimal' ? 0.24 : 1;

  return (
    <div
      className="appearance-preview"
      aria-label={t('settings.previewAria')}
    >
      <div className="appearance-preview-cap">
        <span>{t('settings.previewCap')}</span>
        <span className="appearance-preview-hex">
          {accent.toUpperCase()} · {previewTheme.name}
        </span>
      </div>

      <div
        className="appearance-preview-window"
        style={
          {
            zoom,
            background: previewTheme.bgBase,
            '--preview-sidebar-bg': previewTheme.bgSidebar,
          } as React.CSSProperties
        }
      >
        {/* Свечение от обложки — тот же эффект, что и за сценой приложения */}
        <div
          className="appearance-preview-glow"
          aria-hidden="true"
          style={{
            opacity: value.adaptiveGlow ? 0.42 : 0,
            background: `radial-gradient(ellipse at center, ${hexToRgba(accent, 0.55)} 0%, transparent 68%)`,
          }}
        />

        {/* Заголовок окна */}
        <div className="appearance-preview-titlebar" aria-hidden="true">
          <span className="appearance-preview-logo" style={{ background: accent }} />
          DRIFTUNE
        </div>

        <div className="appearance-preview-body">
          {/* Боковая панель: докнутая или плавающая (настройка «Плавающая боковая панель») */}
          <nav
            className={`appearance-preview-sidebar${value.floatingSidebar ? ' is-floating' : ''}`}
            aria-label={t('settings.previewSidebarAria')}
            style={{ background: value.floatingSidebar ? previewTheme.bgElevated : 'var(--preview-sidebar-bg)' }}
          >
            {[t('common.myWave'), t('library.feedTitle'), t('common.myLikes'), t('common.history'), t('common.settings')].map((item, index) => {
              const active = index === 2;
              return (
                <span
                  key={item}
                  aria-current={active ? 'page' : undefined}
                  className={active ? 'is-active' : undefined}
                  title={item}
                  style={active ? { color: accent, background: hexToRgba(accent, 0.16), borderColor: hexToRgba(accent, 0.45) } : undefined}
                >
                  {item}
                </span>
              );
            })}
          </nav>

          {/* Основная колонка: список «Мои лайки» */}
          <div className="appearance-preview-main">
            <h4>{t('common.myLikes')}</h4>
            <div className="appearance-preview-rows">
              {visibleTracks.map((demo, i) => {
                const active = i === PREVIEW_ACTIVE_ROW;
                const { song, artist } = splitTitle(demo.title);
                const cover = COVER_GRADIENTS[i % COVER_GRADIENTS.length];
                return (
                  <div
                    key={demo.id}
                    data-active={active || undefined}
                    className="appearance-preview-row wc-row-border"
                    style={{
                      padding: rowPadding,
                      background: active ? hexToRgba(accent, 0.16) : 'rgba(255,255,255,0.02)',
                      borderColor: active ? hexToRgba(accent, 0.45) : 'var(--wc-row-border)',
                    }}
                  >
                    <span className="appearance-preview-cover" style={{ background: cover }} aria-hidden="true" />
                    <span className="appearance-preview-rowtext">
                      <b title={song}>{song}</b>
                      <small title={artist}>{artist}</small>
                    </span>
                    <span className="appearance-preview-duration tabular-nums">
                      {formatClock(demo.durationSec)}
                    </span>
                    <Heart
                      className="appearance-preview-heart"
                      style={{ color: active ? accent : 'var(--text-muted)' }}
                      fill={active ? accent : 'none'}
                      aria-hidden="true"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Нижний плеер поверх окна — с размытием по настройке «Матовое стекло» */}
        <div className="appearance-preview-player wc-glass">
          <span
            className="appearance-preview-cover is-player"
            style={{ background: COVER_GRADIENTS[state.trackIndex % COVER_GRADIENTS.length] }}
            aria-hidden="true"
          />
          <span className="appearance-preview-tracktext">
            <b title={splitTitle(track.title).song}>{splitTitle(track.title).song}</b>
            <small title={splitTitle(track.title).artist}>{splitTitle(track.title).artist}</small>
          </span>
          <button
            type="button"
            onClick={() => studioPreviewPlayer.toggle()}
            aria-label={isPlaying ? t('library.wavePause') : t('settings.previewListenDemo')}
            title={isPlaying ? t('library.wavePause') : t('settings.previewListenDemo')}
            className="appearance-preview-play"
            style={{
              background: accent,
              color: 'var(--wc-on-accent, #160b02)',
              boxShadow: `0 0 16px ${hexToRgba(accent, 0.55)}`,
            }}
          >
            {isPlaying ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4 ml-0.5" fill="currentColor" />}
          </button>
          <div className="appearance-preview-wave" role="img" aria-label={t('settings.previewWaveAria')} data-allow-clip="waveform">
            {Array.from(state.status === 'playing' ? levels : IDLE_LEVELS).map((level, i) => {
              const played = i / STUDIO_BAR_COUNT <= progress;
              return (
                <span
                  key={i}
                  style={{
                    width: barWidth,
                    height: `${Math.max(barMinHeight, Math.round(level * 100 * barScale))}%`,
                    borderRadius: barRadius,
                    background: played ? accent : 'rgba(255,255,255,0.24)',
                    opacity: value.waveformStyle === 'minimal' ? 0.85 : 1,
                  }}
                />
              );
            })}
          </div>
          <span className="appearance-preview-clock tabular-nums">
            {formatClock(state.elapsedSec)} / {formatClock(track.durationSec)}
          </span>
        </div>
      </div>

      <p className="appearance-preview-note">
        <b>{t('settings.previewFooterBold')}</b>{t('settings.previewFooterRest')}
      </p>
    </div>
  );
};
