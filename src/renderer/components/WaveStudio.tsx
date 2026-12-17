import { ArrowRight, ChevronDown, ChevronUp, Headphones, Loader2, Pause, Play, RefreshCw, SlidersHorizontal, Sparkles, Waves } from 'lucide-react';
import type { MyWaveViewProps } from './MyWaveView';
import { waveEmptyState } from '../../shared/wave';
import { TrackList } from './TrackList';
import { getHighResArtwork } from '../utils/format';
import atmosphere from '../assets/wave-atmosphere.jpg';

interface WaveStudioProps extends MyWaveViewProps {
  showTracks: boolean;
  onToggleTracks: () => void;
  onOpenTuning: () => void;
}

export function WaveStudio(p: WaveStudioProps) {
  const featured = p.isWaveMode && p.currentTrack ? p.currentTrack : p.waveTracks[0]?.track;
  const art = featured ? getHighResArtwork(featured.artwork_url, featured.user?.avatar_url) : '';
  return <div className="wave-studio" style={{ '--studio-accent': p.accentColor } as React.CSSProperties}>
    <div className="wave-studio-hero">
      {/* Background is a heavily blurred copy of the current artwork */}
      <div className="wave-studio-hero-blur" style={{ backgroundImage: `url(${art || atmosphere})` }} aria-hidden="true" />
      <div className="wave-studio-hero-veil" aria-hidden="true" />
      <div className="wave-studio-intro">
        <div className="studio-eyebrow"><span className="studio-eyebrow-dot" /> ВАША МУЗЫКА · ВАШЕ НАСТРОЕНИЕ</div>
        <h1>Моя волна<span>.</span></h1>
        <div className="wave-studio-buttons">
          <button type="button" className="studio-primary" onClick={p.onStartOrToggleWave}>
            {p.loading ? <Loader2 size={17} className="animate-spin" /> : p.isWavePlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            {p.isWavePlaying ? 'Пауза' : p.isWaveMode && p.currentTrack ? 'Продолжить' : 'Слушать волну'}
          </button>
          <button type="button" className="studio-secondary" onClick={p.onOpenTuning}><SlidersHorizontal size={16} /> Настроить</button>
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
      <div><div className="studio-section-kicker"><Sparkles size={13} /> СОЗДАНО ДЛЯ ВАС</div><h2>Треки вашей волны</h2></div>
      <div className="studio-list-actions">
        <button type="button" onClick={p.onRefreshWave} disabled={p.loading} title="Обновить подборку"><RefreshCw size={15} className={p.loading ? 'animate-spin' : ''} /><span>Обновить</span></button>
        <button type="button" onClick={p.onToggleTracks} aria-expanded={p.showTracks} title={p.showTracks ? 'Скрыть треки' : 'Показать треки'}>{p.showTracks ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
      </div>
    </div>
    {p.showTracks && <div className="studio-track-list">
      <TrackList hideNumbers rows={p.waveTracks.map(w => ({ track: w.track }))} currentTrackId={p.currentTrack?.id} isPlaying={p.isPlaying} likedSet={p.likedSet} repostedSet={p.repostedSet} density={p.density} accentColor={p.accentColor} onPlayTrack={p.onPlayTrack} onTogglePlayPause={p.onTogglePlayPause} onDislike={p.onDislikeWaveTrack} onToggleLike={p.onToggleLike} onToggleRepost={p.onToggleRepost} onAddToPlaylist={p.onAddToPlaylist} onAddToQueue={p.onAddToQueue} onOpenArtist={p.onOpenArtist} onOpenLyrics={p.onOpenLyrics} emptyTitle={p.loading ? 'Собираем вашу волну…' : waveEmptyState(p.waveSettings).title} emptySubtitle={waveEmptyState(p.waveSettings).subtitle} />
      {p.waveTracks.length > 0 && <button type="button" className="studio-load-more" onClick={p.onLoadMoreWave} disabled={p.loading || p.loadingMore}>{p.loadingMore ? 'Загружаем…' : 'Больше треков'} <ArrowRight size={15} /></button>}
    </div>}
  </div>;
}
