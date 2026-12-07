import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Headphones, Loader2, Pause, Play, RefreshCw, SlidersHorizontal, Sparkles, ThumbsDown, Waves, X } from 'lucide-react';
import type { MyWaveViewProps } from './MyWaveView';
import { TrackList } from './TrackList';
import { getHighResArtwork } from '../utils/format';
import { WAVE_ACTIVITIES, WAVE_CHARACTERS, WAVE_GENRES, WAVE_MOODS, createDefaultWaveSettings, type WaveSettings } from '../../shared/wave';
import atmosphere from '../assets/wave-atmosphere.jpg';

interface WaveStudioProps extends MyWaveViewProps {
  showTracks: boolean;
  onToggleTracks: () => void;
  onOpenTuning: () => void;
}

type WaveField = 'mood' | 'genre' | 'activity' | 'character';

const FIELDS: Array<{
  field: WaveField;
  name: string;
  options: ReadonlyArray<{ id: string; label: string }>;
}> = [
  { field: 'mood', name: 'Настроение', options: WAVE_MOODS },
  { field: 'genre', name: 'Жанр', options: WAVE_GENRES },
  { field: 'activity', name: 'Занятие', options: WAVE_ACTIVITIES },
  { field: 'character', name: 'Характер', options: WAVE_CHARACTERS },
];

function valueLabel(options: ReadonlyArray<{ id: string; label: string }>, id: string): string {
  return options.find((item) => item.id === id)?.label ?? options[0]?.label ?? '';
}

export function WaveStudio(p: WaveStudioProps) {
  const featured = p.isWaveMode && p.currentTrack ? p.currentTrack : p.waveTracks[0]?.track;
  const art = featured ? getHighResArtwork(featured.artwork_url, featured.user?.avatar_url) : '';
  const defaults = useMemo(() => createDefaultWaveSettings(), []);
  const [openField, setOpenField] = useState<WaveField | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openField) return;
    const closeOutside = (event: MouseEvent) => {
      if (!chipsRef.current?.contains(event.target as Node)) setOpenField(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpenField(null); };
    document.addEventListener('mousedown', closeOutside);
    window.addEventListener('keydown', closeOnEscape, true);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      window.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [openField]);

  const resetField = (field: WaveField) => p.onChangeSettings({ ...p.waveSettings, [field]: defaults[field] });
  const setField = (field: WaveField, id: string) => {
    p.onChangeSettings({ ...p.waveSettings, [field]: id } as WaveSettings);
    setOpenField(null);
  };

  return <div className="wave-studio" style={{ '--studio-accent': p.accentColor } as React.CSSProperties}>
    <div className="wave-studio-hero">
      {/* Background is a heavily blurred copy of the current artwork */}
      <div className="wave-studio-hero-blur" style={{ backgroundImage: `url(${art || atmosphere})` }} aria-hidden="true" />
      <div className="wave-studio-hero-veil" aria-hidden="true" />
      <div className="wave-studio-intro">
        <div className="studio-eyebrow"><span className="studio-eyebrow-dot" /> ВАША МУЗЫКА · ВАШЕ НАСТРОЕНИЕ</div>
        <h1>Моя волна<span>.</span></h1>
        <p>Музыка под ваш ритм. Знакомые любимые треки и новые находки в одном потоке.</p>
        <div className="wave-studio-buttons">
          <button type="button" className="studio-primary" onClick={p.onStartOrToggleWave}>
            {p.loading ? <Loader2 size={17} className="animate-spin" /> : p.isWavePlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            {p.isWavePlaying ? 'Пауза' : p.isWaveMode && p.currentTrack ? 'Продолжить' : 'Слушать волну'}
          </button>
          <button type="button" className="studio-secondary" onClick={p.onOpenTuning}><SlidersHorizontal size={16} /> Настроить</button>
          {p.isWaveMode && p.currentTrack && <button type="button" className="studio-secondary" onClick={() => p.onDislikeWaveTrack(p.currentTrack!)} aria-label="Не предлагать текущий трек в моей волне" title="Исключить из волны только на этом устройстве"><ThumbsDown size={16} /></button>}
        </div>

        {/* Mood / genre / activity / character as removable, clickable hashtags */}
        <div className="wave-chips" ref={chipsRef} aria-label="Фильтры волны">
          {FIELDS.map(({ field, name, options }) => {
            const current = String(p.waveSettings[field]);
            const isDefault = current === defaults[field];
            const isOpen = openField === field;
            return (
              <span key={field} className="wave-chip-wrap">
                <button
                  type="button"
                  className={`wave-chip ${isOpen ? 'is-open' : ''} ${isDefault ? '' : 'is-set'}`}
                  aria-haspopup="listbox"
                  aria-expanded={isOpen}
                  title={`Изменить: ${name}`}
                  onClick={() => setOpenField(isOpen ? null : field)}
                >
                  <span className="wave-chip-name">{name}</span>
                  <strong>{valueLabel(options, current)}</strong>
                  <ChevronDown size={11} className={isOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
                </button>
                {!isDefault && (
                  <button
                    type="button"
                    className="wave-chip-clear"
                    aria-label={`Сбросить фильтр «${name}»`}
                    title="Убрать фильтр"
                    onClick={() => resetField(field)}
                  >
                    <X size={11} />
                  </button>
                )}
                {isOpen && (
                  <div className="wave-chip-menu" role="listbox" aria-label={name}>
                    {options.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        role="option"
                        aria-selected={option.id === current}
                        className={`wave-chip-option ${option.id === current ? 'is-active' : ''}`}
                        onClick={() => setField(field, option.id)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
              </span>
            );
          })}
        </div>
      </div>
      <div className="wave-studio-feature" aria-label={p.isWaveMode && p.currentTrack ? 'Сейчас в волне' : 'Первый трек подборки'}>
        <div className="studio-feature-art">{art ? <img src={art} alt="" /> : <Waves size={42} strokeWidth={1} />}
          <span className="studio-feature-badge"><span /> {p.isWaveMode && p.currentTrack ? (p.isWavePlaying ? 'СЕЙЧАС ИГРАЕТ' : 'НА ПАУЗЕ') : 'ВАША ПОДБОРКА'}</span>
        </div>
        <div className="studio-feature-caption"><div className="min-w-0"><strong>{featured?.title || 'Музыка ждёт вас'}</strong><small>{featured?.user?.username || 'Включите свою волну'}</small></div><Headphones size={18} /></div>
      </div>
    </div>
    <div className="studio-list-heading">
      <div><div className="studio-section-kicker"><Sparkles size={13} /> СОЗДАНО ДЛЯ ВАС</div><h2>Треки вашей волны</h2><p>Слушайте по порядку или выбирайте то, что хочется сейчас.</p></div>
      <div className="studio-list-actions">
        <button type="button" onClick={p.onRefreshWave} disabled={p.loading} title="Обновить подборку"><RefreshCw size={15} className={p.loading ? 'animate-spin' : ''} /><span>Обновить</span></button>
        <button type="button" onClick={p.onToggleTracks} aria-expanded={p.showTracks} title={p.showTracks ? 'Скрыть треки' : 'Показать треки'}>{p.showTracks ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
      </div>
    </div>
    {p.showTracks && <div className="studio-track-list">
      <TrackList hideNumbers rows={p.waveTracks.map(w => ({ track: w.track }))} currentTrackId={p.currentTrack?.id} isPlaying={p.isPlaying} likedSet={p.likedSet} repostedSet={p.repostedSet} density={p.density} accentColor={p.accentColor} onPlayTrack={p.onPlayTrack} onTogglePlayPause={p.onTogglePlayPause} onDislike={p.onDislikeWaveTrack} onToggleLike={p.onToggleLike} onToggleRepost={p.onToggleRepost} onAddToPlaylist={p.onAddToPlaylist} onAddToQueue={p.onAddToQueue} onOpenArtist={p.onOpenArtist} onOpenLyrics={p.onOpenLyrics} emptyTitle={p.loading ? 'Собираем вашу волну…' : 'Нет треков под выбранные фильтры'} emptySubtitle="Попробуйте выбрать другое настроение или жанр" />
      {p.waveTracks.length > 0 && <button type="button" className="studio-load-more" onClick={p.onLoadMoreWave} disabled={p.loading || p.loadingMore}>{p.loadingMore ? 'Загружаем…' : 'Больше треков'} <ArrowRight size={15} /></button>}
    </div>}
  </div>;
}
