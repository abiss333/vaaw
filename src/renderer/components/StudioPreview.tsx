import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import type { UiCustomizationSettings } from '../../shared/customization';
import { hexToRgba, getSurfaceTheme } from '../../shared/customization';
import {
  STUDIO_BAR_COUNT,
  STUDIO_DEMO_TRACKS,
  formatClock,
  levelsDifferEnough,
  studioPreviewPlayer,
} from '../services/studioPreviewPlayer';

/**
 * «Живой» предпросмотр оформления в Студии кастомизации.
 * Не картинка и не макет: кнопки управляют синтезированным демо-плеером
 * (см. services/studioPreviewPlayer), полосы волны анимируются в темпе звука,
 * таймер/трек/состояние честные. Без AudioContext панель просто не заиграет
 * (кнопки останутся кликабельными, но безмолвными).
 */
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
  const previewFont = { compact: 11, normal: 12, large: 14 }[value.fontScale];
  const previewPad = value.density === 'compact' ? '6px 12px' : '10px 12px';
  const previewBorder = {
    subtle: 'rgba(255,255,255,0.08)',
    crisp: 'rgba(255,255,255,0.15)',
    bright: 'rgba(255,255,255,0.32)',
  }[value.cardBorderLevel];

  const progress = track.durationSec > 0 ? Math.min(1, state.elapsedSec / track.durationSec) : 0;
  const isPlaying = state.status === 'playing';
  const RepeatIcon = state.repeat === 'one' ? Repeat1 : Repeat;

  return (
    <div
      className="custom-preview"
      style={{ background: previewTheme.bgElevated, borderColor: previewBorder }}
      aria-label="Предпросмотр оформления — живой демо-плеер"
    >
      <div className="custom-preview-head">
        <span>Предпросмотр{isPlaying ? ' · играет' : ''}</span>
        <span className="custom-preview-hex tabular-nums">
          {formatClock(state.elapsedSec)} / {formatClock(track.durationSec)} · {value.accentColor.toUpperCase()}
        </span>
      </div>

      {/* Карточка трека */}
      <div
        className="custom-preview-track"
        style={{ padding: previewPad, borderColor: previewBorder, fontSize: previewFont, background: hexToRgba(value.accentColor, 0.16) }}
      >
        <button
          type="button"
          onClick={() => studioPreviewPlayer.toggle()}
          aria-label={isPlaying ? 'Пауза' : 'Слушать демо'}
          title={isPlaying ? 'Пауза' : 'Слушать демо'}
          className="custom-preview-art cursor-pointer"
          style={{
            background: `linear-gradient(135deg, ${value.accentColor}, ${hexToRgba(value.accentColor, 0.35)})`,
          }}
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="custom-preview-title truncate">{track.title}</div>
          <div className="custom-preview-sub">{track.artistLine}</div>
        </div>
        <button
          type="button"
          onClick={() => studioPreviewPlayer.toggleLike()}
          aria-pressed={state.liked}
          aria-label={state.liked ? 'Убрать из лайков' : 'Нравится'}
          title={state.liked ? 'Убрать из лайков' : 'Нравится'}
          className="custom-preview-like cursor-pointer transition-transform active:scale-90"
          style={{ color: value.accentColor }}
        >
          <svg viewBox="0 0 24 24" width="15" height="15" fill={state.liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 21s-7.5-4.9-10-9.3C.4 8.4 2.7 5 6.5 5c2.2 0 3.9 1.2 5.5 3.2C13.6 6.2 15.3 5 17.5 5c3.8 0 6.1 3.4 4.5 6.7C19.5 16.1 12 21 12 21z" />
          </svg>
        </button>
      </div>

      {/* Волноформа: доля сыгранного подкрашена, высота — живой звук */}
      <div className="custom-preview-wave" role="img" aria-label="Волноформа демо-трека">
        {levels.map((level, i) => {
          const played = i / STUDIO_BAR_COUNT <= progress;
          const style: React.CSSProperties = {
            height: `${Math.max(8, Math.round(level * 100))}%`,
            background: played ? value.accentColor : 'rgba(255,255,255,0.22)',
            opacity: value.waveformStyle === 'minimal' ? 0.85 : 1,
            width: value.waveformStyle === 'minimal' ? 2 : value.waveformStyle === 'classic' ? 4 : 3,
            borderRadius: value.waveformStyle === 'mirrored' ? 999 : 2,
          };
          return (
            <span
              key={i}
              style={style}
              className={value.waveformStyle === 'mirrored' ? 'custom-preview-bar is-mirrored' : 'custom-preview-bar'}
            />
          );
        })}
      </div>

      {/* Транспорт */}
      <div className="custom-preview-controls">
        <button
          type="button"
          onClick={() => studioPreviewPlayer.toggleShuffle()}
          aria-pressed={state.shuffle}
          aria-label="Перемешать демо"
          title="Перемешать демо"
          className="w-8 h-8 grid place-items-center rounded-full cursor-pointer transition"
          style={{ color: state.shuffle ? value.accentColor : '#e8e8ee' }}
        >
          <Shuffle className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => studioPreviewPlayer.prev()}
          aria-label="Предыдущее демо"
          title="Предыдущее демо"
          className="w-8 h-8 grid place-items-center rounded-full cursor-pointer text-[#e8e8ee] hover:text-white transition"
        >
          <SkipBack className="w-4 h-4" fill="currentColor" />
        </button>
        <button
          type="button"
          onClick={() => studioPreviewPlayer.toggle()}
          aria-label={isPlaying ? 'Пауза' : 'Слушать демо'}
          title={isPlaying ? 'Пауза' : 'Слушать демо'}
          className="w-9 h-9 grid place-items-center rounded-full cursor-pointer transition hover:brightness-110 active:scale-95"
          style={{
            background: value.accentColor,
            color: '#160b02',
            boxShadow: `0 4px 16px ${hexToRgba(value.accentColor, 0.5)}`,
          }}
        >
          {isPlaying ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4 ml-0.5" fill="currentColor" />}
        </button>
        <button
          type="button"
          onClick={() => studioPreviewPlayer.next()}
          aria-label="Следующее демо"
          title="Следующее демо"
          className="w-8 h-8 grid place-items-center rounded-full cursor-pointer text-[#e8e8ee] hover:text-white transition"
        >
          <SkipForward className="w-4 h-4" fill="currentColor" />
        </button>
        <button
          type="button"
          onClick={() => studioPreviewPlayer.cycleRepeat()}
          aria-pressed={state.repeat !== 'off'}
          aria-label={state.repeat === 'one' ? 'Повтор текущего демо' : state.repeat === 'all' ? 'Повтор по кругу' : 'Повтор выключен'}
          title={state.repeat === 'one' ? 'Повтор текущего демо' : state.repeat === 'all' ? 'Повтор по кругу' : 'Повтор выключен'}
          className="w-8 h-8 grid place-items-center rounded-full cursor-pointer transition"
          style={{ color: state.repeat !== 'off' ? value.accentColor : '#e8e8ee' }}
        >
          <RepeatIcon className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
