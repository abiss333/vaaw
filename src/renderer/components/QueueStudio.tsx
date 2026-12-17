import { useState } from 'react';
import { GripVertical, Heart, Maximize2, Minimize2, MoreHorizontal, Music2, Pause, Play, ThumbsDown, Trash2, X } from 'lucide-react';
import type { QueueDrawerProps } from './QueueDrawer';
import { TrackActionMenu } from './TrackActionMenu';
import { DesignToggle } from './DesignToggle';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { startTrackDrag } from '../utils/trackDrag';

const QUEUE_DRAG = 'application/x-driftune-queue-index';
export function QueueStudio(p: QueueDrawerProps) {
  const [wide, setWide] = useState(false);
  const [menu, setMenu] = useState<{ index: number; x: number; y: number } | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  if (!p.open) return null;
  const current = p.queue[p.currentIndex];
  const upcoming = p.queue.map((_, i) => i).filter(i => i > p.currentIndex);
  const previous = p.queue.map((_, i) => i).filter(i => i < p.currentIndex);
  const activeMenu = menu ? p.queue[menu.index] : null;
  const play = (index: number) => index === p.currentIndex ? p.onTogglePlay() : p.onSelectIndex(index);
  const row = (index: number) => {
    const track = p.queue[index], liked = p.likedSet.has(track.id), art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
    const open = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setMenu({ index, x: e.clientX, y: e.clientY }); };
    return <div key={`${track.id}-${index}`} draggable onDragStart={event => { startTrackDrag(event, track); event.dataTransfer.effectAllowed = 'copyMove'; event.dataTransfer.setData(QUEUE_DRAG, String(index)); }} onDragEnd={() => setDrop(null)}
      onDragOver={event => { if (event.dataTransfer.types.includes(QUEUE_DRAG)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDrop(index); } }}
      onDrop={event => { if (!event.dataTransfer.types.includes(QUEUE_DRAG)) return; event.preventDefault(); const from = event.dataTransfer.getData(QUEUE_DRAG); if (/^\d+$/.test(from)) p.onMove(Number(from), index); setDrop(null); setMenu(null); }} onContextMenu={open}
      className={`studio-queue-row ${drop === index ? 'is-drop' : ''}`}>
      <GripVertical size={14} className="studio-grip" aria-hidden="true" />
      <button type="button" className="studio-row-cover" aria-label={`Воспроизвести: ${track.title}`} onClick={() => play(index)}>{art ? <img src={art} alt="" loading="lazy" /> : <Music2 size={16} />}<span><Play size={14} fill="currentColor" /></span></button>
      <button type="button" className="studio-row-info" onClick={() => play(index)}><strong>{track.title}</strong><small>{track.user?.username || 'SoundCloud'}</small></button>
      <span className="studio-row-time">{formatDuration(track.duration)}</span>
      <button type="button" className={`studio-icon ${liked ? 'is-liked' : ''}`} onClick={() => p.onLike(track)} aria-label={liked ? 'Убрать лайк' : 'Лайкнуть трек'} aria-pressed={liked} title={liked ? 'Убрать лайк' : 'Лайкнуть трек'}><Heart size={16} fill={liked ? 'currentColor' : 'none'} /></button>
      <button type="button" className="studio-icon studio-dislike" onClick={() => p.onDislike(track)} aria-label={`Не предлагать в моей волне: ${track.title}`} title="Не предлагать в моей волне — только на этом устройстве"><ThumbsDown size={16} /></button>
      <button type="button" className="studio-icon" onClick={open} aria-label={`Действия: ${track.title}`} title="Действия с треком"><MoreHorizontal size={18} /></button>
      {index !== p.currentIndex && <button type="button" className="studio-icon studio-remove" onClick={() => p.onRemoveIndex(index)} aria-label={`Убрать из очереди: ${track.title}`} title="Убрать из очереди"><Trash2 size={16} /></button>}
    </div>;
  };
  const art = current ? getHighResArtwork(current.artwork_url, current.user?.avatar_url) : '';
  const openCurrent = (event: React.MouseEvent) => { event.preventDefault(); event.stopPropagation(); setMenu({ index: p.currentIndex, x: event.clientX, y: event.clientY }); };
  return <aside className={`studio-queue ${wide ? 'studio-queue-wide' : ''}`} style={{ '--studio-accent': p.accentColor } as React.CSSProperties}>
    <header className="studio-queue-header"><div><div className="studio-queue-kicker">ВАША МУЗЫКА</div><h2>Очередь<span>.</span></h2></div><div className="studio-queue-tools">
      {p.onToggleDesign && <DesignToggle modern onToggle={p.onToggleDesign} />}
      <button type="button" onClick={() => setWide(v => !v)} title={wide ? 'Обычная ширина очереди' : 'Расширить очередь'} aria-label={wide ? 'Обычная ширина очереди' : 'Расширить очередь'}>{wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
      <button type="button" onClick={p.onClose} title="Закрыть очередь" aria-label="Закрыть очередь"><X size={18} /></button>
    </div></header>
    <div className="studio-queue-scroll">
      {current && <section className="studio-queue-current-section"><div className="studio-queue-label"><span className="studio-live-dot" /> СЕЙЧАС ИГРАЕТ</div>
        <div className={`studio-current-card ${drop === p.currentIndex ? 'is-drop' : ''}`} onContextMenu={openCurrent} draggable onDragStart={event => { startTrackDrag(event, current); event.dataTransfer.effectAllowed = 'copyMove'; event.dataTransfer.setData(QUEUE_DRAG, String(p.currentIndex)); }} onDragEnd={() => setDrop(null)} onDragOver={event => { if (event.dataTransfer.types.includes(QUEUE_DRAG)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDrop(p.currentIndex); } }} onDrop={event => { if (!event.dataTransfer.types.includes(QUEUE_DRAG)) return; event.preventDefault(); const from = event.dataTransfer.getData(QUEUE_DRAG); if (/^\d+$/.test(from)) p.onMove(Number(from), p.currentIndex); setDrop(null); setMenu(null); }}>
          <button type="button" className="studio-current-art" onClick={() => play(p.currentIndex)} aria-label={`${p.isPlaying ? 'Пауза' : 'Воспроизвести'}: ${current.title}`}>{art ? <img src={art} alt="" /> : <Music2 size={24} />}<span>{p.isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</span></button>
          <div className="studio-current-info"><div className="studio-current-top"><div className="min-w-0"><strong>{current.title}</strong><small>{current.user?.username || 'SoundCloud'}</small></div><button type="button" className="studio-icon" onClick={openCurrent} aria-label={`Действия: ${current.title}`} title="Действия с треком"><MoreHorizontal size={18} /></button></div>
            <div className="studio-current-actions"><button type="button" className={`studio-icon ${p.likedSet.has(current.id) ? 'is-liked' : ''}`} onClick={() => p.onLike(current)} aria-label={p.likedSet.has(current.id) ? 'Убрать лайк' : 'Лайкнуть трек'} aria-pressed={p.likedSet.has(current.id)}><Heart size={15} fill={p.likedSet.has(current.id) ? 'currentColor' : 'none'} /></button><button type="button" className="studio-icon" onClick={() => p.onDislike(current)} aria-label={`Не предлагать в моей волне: ${current.title}`} title="Не предлагать в моей волне — только на этом устройстве"><ThumbsDown size={15} /></button></div>
            <div className="studio-sound-bars" aria-hidden="true">{[8,15,10,19,12,24,14,21,11,17,9,23,15,19,11,16,8,21,13,17,9,14,11,20,9,15,12,19,8,14,11,17].map((height, i) => <span key={i} style={{ height }} />)}</div>
          </div>
        </div>
      </section>}
      <div className="studio-queue-section-head"><div><div className="studio-queue-label">ДАЛЕЕ</div><p>Следующие треки</p></div>{p.currentIndex >= 0 && upcoming.length > 0 && <button type="button" onClick={p.onClearUpcoming} title="Удалить следующие треки и остановить автодобавление волны">Очистить</button>}</div>
      {p.queue.length === 0 ? <div className="studio-queue-empty"><Music2 size={24} /><strong>Здесь будет ваша музыка</strong><span>Запустите трек или добавьте его в очередь.</span></div> : upcoming.length ? <div className="studio-queue-rows">{upcoming.map(row)}</div> : <div className="studio-queue-empty studio-queue-empty-small">Следующих треков пока нет.</div>}
      {previous.length > 0 && <section className="studio-queue-previous"><div className="studio-queue-label">РАНЕЕ В ОЧЕРЕДИ</div><div className="studio-queue-rows">{previous.map(row)}</div></section>}
    </div>
    <footer className="studio-queue-footer"><span className="studio-live-dot" /> Перетащите трек, чтобы изменить порядок</footer>
    {menu && activeMenu && <TrackActionMenu track={activeMenu} x={menu.x} y={menu.y} liked={p.likedSet.has(activeMenu.id)} reposted={p.repostedSet.has(activeMenu.id)} playing={menu.index === p.currentIndex && p.isPlaying} onClose={() => setMenu(null)} onPlay={() => play(menu.index)} onLike={() => p.onLike(activeMenu)} onRepost={() => p.onRepost(activeMenu)} onDislike={() => p.onDislike(activeMenu)} onPlaylist={() => p.onPlaylist(activeMenu)} onArtist={activeMenu.user?.id ? () => p.onArtist(activeMenu.user.id) : undefined} onLyrics={() => p.onLyrics(activeMenu)} onNext={menu.index !== p.currentIndex && p.currentIndex >= 0 ? () => p.onPlayNext(menu.index) : undefined} onRemoveQueue={menu.index !== p.currentIndex ? () => p.onRemoveIndex(menu.index) : undefined} />}
  </aside>;
}
