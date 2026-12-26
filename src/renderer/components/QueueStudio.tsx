import { useEffect, useRef, useState } from 'react';
import { GripVertical, MoreHorizontal, Music2, Pause, Play, ThumbsDown, Trash2, X } from 'lucide-react';
import type { QueueDrawerProps } from './QueueDrawer';
import { TrackActionMenu } from './TrackActionMenu';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { startTrackDrag } from '../utils/trackDrag';
import { ArtworkImage } from './ArtworkImage';
import { PopHeart } from './PopHeart';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';
import { TrackLink, UserLink } from './EntityLink';

const QUEUE_DRAG = 'application/x-driftune-queue-index';
export function QueueStudio(p: QueueDrawerProps) {
  const [menu, setMenu] = useState<{ index: number; x: number; y: number } | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const [kbIndex, setKbIndex] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // Клавиатура: ↑/↓ — выбор трека в очереди, Enter — играть, Delete — убрать (не текущий).
  useEffect(() => {
    if (!p.open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (menu) return; // открыто меню действий — клавиатура принадлежит ему
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (p.queue.length === 0) return;
      const base = kbIndex ?? p.currentIndex;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        const next = ((base < 0 ? 0 : base) + delta + p.queue.length) % p.queue.length;
        setKbIndex(next);
        scrollRef.current?.querySelector(`[data-queue-row="${next}"]`)?.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (event.key === 'Enter') {
        // Если фокус на кнопке — её нативный Enter важнее нашей навигации
        if (target?.tagName === 'BUTTON') return;
        event.preventDefault();
        const idx = base >= 0 ? base : p.currentIndex;
        if (idx >= 0) {
          if (idx === p.currentIndex) p.onTogglePlay(); else p.onSelectIndex(idx);
        }
        return;
      }
      if (event.key === 'Delete') {
        const idx = base >= 0 ? base : -1;
        if (idx >= 0 && idx !== p.currentIndex) {
          event.preventDefault();
          p.onRemoveIndex(idx);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    setKbIndex((value) => (value === null || value >= p.queue.length ? null : value));
  }, [p.queue.length]);

  // Esc закрывает очередь (capture — раньше фоновых обработчиков)
  useEscapeKey(p.onClose, p.open);

  if (!p.open) return null;
  const current = p.queue[p.currentIndex];
  const upcoming = p.queue.map((_, i) => i).filter(i => i > p.currentIndex);
  const previous = p.queue.map((_, i) => i).filter(i => i < p.currentIndex);
  const activeMenu = menu ? p.queue[menu.index] : null;
  const play = (index: number) => index === p.currentIndex ? p.onTogglePlay() : p.onSelectIndex(index);
  const row = (index: number) => {
    const track = p.queue[index], liked = p.likedSet.has(track.id), art = getHighResArtwork(track.artwork_url, 300);
    const open = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setMenu({ index, x: e.clientX, y: e.clientY }); };
    return <div key={`${track.id}-${index}`} draggable onDragStart={event => { startTrackDrag(event, track); event.dataTransfer.effectAllowed = 'copyMove'; event.dataTransfer.setData(QUEUE_DRAG, String(index)); }} onDragEnd={() => setDrop(null)}
      onDragOver={event => { if (event.dataTransfer.types.includes(QUEUE_DRAG)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDrop(index); } }}
      onDrop={event => { if (!event.dataTransfer.types.includes(QUEUE_DRAG)) return; event.preventDefault(); const from = event.dataTransfer.getData(QUEUE_DRAG); if (/^\d+$/.test(from)) p.onMove(Number(from), index); setDrop(null); setMenu(null); }} onContextMenu={open}
      className={`studio-queue-row ${drop === index ? 'is-drop' : ''} ${kbIndex === index ? 'is-kb' : ''}`} data-queue-row={index}>
      <GripVertical size={14} className="studio-grip" aria-hidden="true" />
      <button type="button" className="studio-row-cover" aria-label={t('main.queuePlayAria', { title: track.title })} onClick={() => play(index)}><ArtworkImage src={art} alt="" fallbackText={track.title} className="w-full h-full" /><span className="studio-cover-play"><Play size={14} fill="currentColor" /></span></button>
      <div className="studio-row-info" role="button" tabIndex={0} onClick={() => play(index)} onKeyDown={(event) => { if (event.target !== event.currentTarget) return; if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); play(index); } }}><TrackLink track={track} onOpenTrack={p.onOpenTrack} className="block max-w-full"><strong>{track.title}</strong></TrackLink><UserLink userId={track.user?.id} onOpen={p.onArtist} className="block max-w-full"><small>{track.user?.username || 'SoundCloud'}</small></UserLink></div>
      <span className="studio-row-time">{formatDuration(track.duration)}</span>
      <Tooltip label={liked ? t('player.unlikeShort') : t('main.queueLikeTrack')}><button type="button" className={`studio-icon ${liked ? 'is-liked' : ''}`} onClick={() => p.onLike(track)} aria-label={liked ? t('player.unlikeShort') : t('main.queueLikeTrack')} aria-pressed={liked}><PopHeart size={16} liked={liked} /></button></Tooltip>
      <Tooltip label={t('main.queueWaveDislikeTitle')}><button type="button" className="studio-icon studio-dislike" onClick={() => p.onDislike(track)} aria-label={t('main.queueWaveDislikeAria', { title: track.title })}><ThumbsDown size={16} /></button></Tooltip>
      <Tooltip label={t('library.trackActionsTitle')}><button type="button" className="studio-icon" onClick={open} aria-label={t('library.trackActionsAria', { title: track.title })}><MoreHorizontal size={18} /></button></Tooltip>
      {index !== p.currentIndex && <Tooltip label={t('main.queueRemoveTitle')}><button type="button" className="studio-icon studio-remove" onClick={() => p.onRemoveIndex(index)} aria-label={t('main.queueRemoveAria', { title: track.title })}><Trash2 size={16} /></button></Tooltip>}
    </div>;
  };
  const art = current ? getHighResArtwork(current.artwork_url) : '';
  const openCurrent = (event: React.MouseEvent) => { event.preventDefault(); event.stopPropagation(); setMenu({ index: p.currentIndex, x: event.clientX, y: event.clientY }); };
  return <aside className="studio-queue" style={{ '--studio-accent': p.accentColor } as React.CSSProperties}>
    <header className="studio-queue-header"><div className="studio-queue-header-text"><div className="studio-queue-kicker">{t('main.queueKicker')}</div><h2>{t('main.queueTitle')}<span>.</span></h2></div><div className="studio-queue-tools">
      <Tooltip label={t('main.queueCloseAria')}><button type="button" onClick={p.onClose} aria-label={t('main.queueCloseAria')}><X size={18} /></button></Tooltip>
    </div></header>
    <div className="studio-queue-scroll" ref={scrollRef}>
      {current && <section className="studio-queue-current-section"><div className="studio-queue-label"><span className="studio-live-dot" /> {t('main.queueNowPlaying')}</div>
        <div className={`studio-current-card ${drop === p.currentIndex ? 'is-drop' : ''} ${kbIndex === p.currentIndex ? 'is-kb' : ''}`} data-queue-row={p.currentIndex} onContextMenu={openCurrent} draggable onDragStart={event => { startTrackDrag(event, current); event.dataTransfer.effectAllowed = 'copyMove'; event.dataTransfer.setData(QUEUE_DRAG, String(p.currentIndex)); }} onDragEnd={() => setDrop(null)} onDragOver={event => { if (event.dataTransfer.types.includes(QUEUE_DRAG)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDrop(p.currentIndex); } }} onDrop={event => { if (!event.dataTransfer.types.includes(QUEUE_DRAG)) return; event.preventDefault(); const from = event.dataTransfer.getData(QUEUE_DRAG); if (/^\d+$/.test(from)) p.onMove(Number(from), p.currentIndex); setDrop(null); setMenu(null); }}>
          <button type="button" className="studio-current-art" onClick={() => play(p.currentIndex)} aria-label={`${p.isPlaying ? t('library.wavePause') : t('library.playTrack')}: ${current.title}`}><ArtworkImage src={art} alt="" fallbackText={current.title} className="w-full h-full" /><span className="studio-cover-play">{p.isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</span></button>
          <div className="studio-current-info"><div className="studio-current-top"><div className="min-w-0"><TrackLink track={current} onOpenTrack={p.onOpenTrack} className="block max-w-full"><strong>{current.title}</strong></TrackLink><UserLink userId={current.user?.id} onOpen={p.onArtist} className="block max-w-full"><small>{current.user?.username || 'SoundCloud'}</small></UserLink></div><Tooltip label={t('library.trackActionsTitle')}><button type="button" className="studio-icon" onClick={openCurrent} aria-label={t('library.trackActionsAria', { title: current.title })}><MoreHorizontal size={18} /></button></Tooltip></div>
            <div className="studio-current-actions"><button type="button" className={`studio-icon ${p.likedSet.has(current.id) ? 'is-liked' : ''}`} onClick={() => p.onLike(current)} aria-label={p.likedSet.has(current.id) ? t('player.unlikeShort') : t('main.queueLikeTrack')} aria-pressed={p.likedSet.has(current.id)}><PopHeart size={15} liked={p.likedSet.has(current.id)} /></button><Tooltip label={t('main.queueWaveDislikeTitle')}><button type="button" className="studio-icon" onClick={() => p.onDislike(current)} aria-label={t('main.queueWaveDislikeAria', { title: current.title })}><ThumbsDown size={15} /></button></Tooltip></div>
          </div>
        </div>
      </section>}
      <div className="studio-queue-section-head"><div><div className="studio-queue-label">{t('main.queueUpNext')}</div><p>{t('main.queueUpNextSub')}</p></div>{p.currentIndex >= 0 && upcoming.length > 0 && <Tooltip label={t('main.queueClearTitle')}><button aria-label={t('main.queueClearTitle')} type="button" onClick={p.onClearUpcoming}>{t('main.queueClearButton')}</button></Tooltip>}</div>
      {p.queue.length === 0 ? <div className="studio-queue-empty"><Music2 size={24} /><strong>{t('main.queueEmptyTitle')}</strong><span>{t('main.queueEmptyHint')}</span>{p.onStartWave && <button type="button" className="studio-empty-cta" onClick={p.onStartWave}><Play size={12} fill="currentColor" /> {t('main.queueListenWave')}</button>}</div> : upcoming.length ? <div className="studio-queue-rows">{upcoming.map(row)}</div> : <div className="studio-queue-empty studio-queue-empty-small">{t('main.queueNoUpcoming')}</div>}
      {previous.length > 0 && <section className="studio-queue-previous"><div className="studio-queue-label">{t('main.queueEarlier')}</div><div className="studio-queue-rows">{previous.map(row)}</div></section>}
    </div>
    <footer className="studio-queue-footer"><span className="studio-live-dot" /> {t('main.queueFooterHint')}</footer>
    {menu && activeMenu && <TrackActionMenu track={activeMenu} x={menu.x} y={menu.y} liked={p.likedSet.has(activeMenu.id)} reposted={p.repostedSet.has(activeMenu.id)} playing={menu.index === p.currentIndex && p.isPlaying} onClose={() => setMenu(null)} onPlay={() => play(menu.index)} onLike={() => p.onLike(activeMenu)} onRepost={() => p.onRepost(activeMenu)} onDislike={() => p.onDislike(activeMenu)} onPlaylist={() => p.onPlaylist(activeMenu)} onArtist={activeMenu.user?.id ? () => p.onArtist(activeMenu.user.id) : undefined} onLyrics={() => p.onLyrics(activeMenu)} onNext={menu.index !== p.currentIndex && p.currentIndex >= 0 ? () => p.onPlayNext(menu.index) : undefined} onRemoveQueue={menu.index !== p.currentIndex ? () => p.onRemoveIndex(menu.index) : undefined} />}
  </aside>;
}
