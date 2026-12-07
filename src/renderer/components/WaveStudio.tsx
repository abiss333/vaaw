import { ArrowRight, ChevronDown, ChevronUp, Headphones, Loader2, Pause, Play, RefreshCw, SlidersHorizontal, Sparkles, ThumbsDown, Waves } from 'lucide-react';
import type { MyWaveViewProps } from './MyWaveView';
import { TrackList } from './TrackList';
import { getHighResArtwork } from '../utils/format';
import { WAVE_ACTIVITIES, WAVE_CHARACTERS, WAVE_GENRES, WAVE_MOODS } from '../../shared/wave';
import atmosphere from '../assets/wave-atmosphere.jpg';

interface WaveStudioProps extends MyWaveViewProps {
  showTracks: boolean;
  onToggleTracks: () => void;
  onOpenTuning: () => void;
}

export function WaveStudio(p: WaveStudioProps) {
  const featured = p.isWaveMode && p.currentTrack ? p.currentTrack : p.waveTracks[0]?.track;
  const art = featured ? getHighResArtwork(featured.artwork_url, featured.user?.avatar_url) : '';
  const tags = [
    { name: 'Настроение', value: WAVE_MOODS.find(item => item.id === p.waveSettings.mood)?.label || 'Любое' },
    { name: 'Жанр', value: WAVE_GENRES.find(item => item.id === p.waveSettings.genre)?.label || 'Все жанры' },
    { name: 'Занятие', value: WAVE_ACTIVITIES.find(item => item.id === p.waveSettings.activity)?.label || 'Любое' },
    { name: 'Характер', value: WAVE_CHARACTERS.find(item => item.id === p.waveSettings.character)?.label || 'Баланс' },
  ];
  return <div className="wave-studio" style={{ '--studio-accent': p.accentColor } as React.CSSProperties}>
    <div className="wave-studio-hero" style={{ backgroundImage: `linear-gradient(90deg, rgba(10,12,20,.96) 0%, rgba(10,12,20,.88) 40%, rgba(10,12,20,.45) 100%), url(${atmosphere})` }}>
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
      </div>
      <div className="wave-studio-feature" aria-label={p.isWaveMode && p.currentTrack ? 'Сейчас в волне' : 'Первый трек подборки'}>
        <div className="studio-feature-art">{art ? <img src={art} alt="" /> : <Waves size={42} strokeWidth={1} />}
          <span className="studio-feature-badge"><span /> {p.isWaveMode && p.currentTrack ? (p.isWavePlaying ? 'СЕЙЧАС ИГРАЕТ' : 'НА ПАУЗЕ') : 'ВАША ПОДБОРКА'}</span>
        </div>
        <div className="studio-feature-caption"><div className="min-w-0"><strong>{featured?.title || 'Музыка ждёт вас'}</strong><small>{featured?.user?.username || 'Включите свою волну'}</small></div><Headphones size={18} /></div>
      </div>
    </div>
    <div className="studio-tuning">
      <div className="studio-tuning-label"><SlidersHorizontal size={15} /> <span>ВАША ВОЛНА</span></div>
      <div className="studio-tuning-tags">{tags.map(tag => <button key={tag.name} type="button" onClick={p.onOpenTuning} title={`Настроить: ${tag.name}`}><span>{tag.name}</span><strong>{tag.value}</strong><ChevronDown size={12} /></button>)}</div>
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
