import { startTrackDrag } from '../utils/trackDrag';
import React, { useState } from 'react';
import { Heart, Maximize2, Minimize2, MoreHorizontal, Music, Pause, Play, ThumbsDown, Trash2, X } from 'lucide-react';
import type { ScTrack } from '../../shared/types';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { TrackActionMenu } from './TrackActionMenu';
import { QueueStudio } from './QueueStudio';
import { DesignToggle } from './DesignToggle';

const QUEUE_DRAG = 'application/x-driftune-queue-index';
export interface QueueDrawerProps {
  modern?: boolean;
  onToggleDesign?: () => void;
  open: boolean; queue: ScTrack[]; currentIndex: number; accentColor: string; isPlaying: boolean;
  likedSet: Set<number>; repostedSet: Set<number>;
  onSelectIndex: (idx: number) => void; onTogglePlay: () => void;
  onRemoveIndex: (idx: number) => void; onMove: (from: number, to: number) => void; onPlayNext: (idx: number) => void;
  onClearUpcoming: () => void; onClose: () => void;
  onLike: (track: ScTrack) => void; onRepost: (track: ScTrack) => void; onDislike: (track: ScTrack) => void;
  onPlaylist: (track: ScTrack) => void; onArtist: (id: number) => void; onLyrics: (track: ScTrack) => void;
}

const ClassicQueue: React.FC<QueueDrawerProps> = ({ onToggleDesign, open, queue, currentIndex, accentColor, isPlaying, likedSet, repostedSet, onSelectIndex, onTogglePlay, onRemoveIndex, onMove, onPlayNext, onClearUpcoming, onClose, onLike, onRepost, onDislike, onPlaylist, onArtist, onLyrics }) => {
  const [ultraWide, setUltraWide] = useState(false);
  const [menu, setMenu] = useState<{ index: number; x: number; y: number } | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  if (!open) return null;
  const menuTrack = menu ? queue[menu.index] : null;
  const play = (idx: number) => idx === currentIndex ? onTogglePlay() : onSelectIndex(idx);
  return <aside className={`${ultraWide ? 'w-[74vw] max-w-[1080px]' : 'w-[420px] min-[1280px]:w-[520px] max-w-[calc(100vw-16px)]'} max-[1099px]:fixed max-[1099px]:right-0 max-[1099px]:top-12 max-[1099px]:bottom-[92px] max-[1099px]:z-40 max-[1099px]:shadow-2xl shrink-0 border-l border-white/[0.08] bg-[color-mix(in_srgb,var(--wc-accent)_10%,#0c0c12)] flex flex-col select-none transition-[width] duration-200`}>
    <div className="h-12 px-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
      <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">Очередь воспроизведения</span>
      <div className="flex items-center gap-1.5">
        {onToggleDesign && <DesignToggle modern={false} onToggle={onToggleDesign} />}
        {queue.length > currentIndex + 1 && <button type="button" onClick={onClearUpcoming} title="Удалить все следующие треки; автодобавление волны остановится" className="text-[11px] text-zinc-300 hover:text-white px-2.5 py-1 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_18%,transparent)] border border-white/[0.08] cursor-pointer">Очистить далее</button>}
        <button type="button" onClick={() => setUltraWide(v => !v)} title={ultraWide ? 'Обычная ширина очереди' : 'Расширить очередь'} aria-label={ultraWide ? 'Обычная ширина очереди' : 'Расширить очередь'} className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] cursor-pointer">{ultraWide ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}</button>
        <button type="button" onClick={onClose} aria-label="Закрыть очередь" className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] cursor-pointer"><X className="w-4 h-4" /></button>
      </div>
    </div>
    <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
      {queue.length === 0 ? <div className="text-center py-12 px-4 text-xs text-zinc-500">Очередь пуста. Нажмите на любой трек для воспроизведения.</div> : queue.map((track, idx) => {
        const active = idx === currentIndex, liked = likedSet.has(track.id);
        const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
        const openMenu = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setMenu({ index: idx, x: e.clientX, y: e.clientY }); };
        return <div key={`${track.id}-${idx}`} draggable onDragStart={e => { startTrackDrag(e, track); e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData(QUEUE_DRAG, String(idx)); }} onDragEnd={() => setDropIndex(null)}
          onDragOver={e => { if (e.dataTransfer.types.includes(QUEUE_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropIndex(idx); } }}
          onDrop={e => { if (!e.dataTransfer.types.includes(QUEUE_DRAG)) return; e.preventDefault(); const raw = e.dataTransfer.getData(QUEUE_DRAG); if (/^\d+$/.test(raw)) onMove(Number(raw), idx); setDropIndex(null); setMenu(null); }}
          onContextMenu={openMenu} style={active ? { backgroundColor: `color-mix(in srgb, ${accentColor} 12%, transparent)`, borderColor: `color-mix(in srgb, ${accentColor} 40%, transparent)` } : undefined}
          className={`group flex items-center gap-2 px-3 py-2 rounded-xl border transition ${active ? '' : 'wc-track-row wc-row-border'} ${dropIndex === idx ? 'ring-1 ring-orange-400' : ''}`}>
          <button type="button" onClick={() => play(idx)} aria-label={`${active && isPlaying ? 'Пауза' : 'Воспроизвести'}: ${track.title}`} className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-800 border border-white/[0.08] cursor-pointer">
            {art ? <img src={art} alt="" loading="lazy" className="w-full h-full object-cover" /> : <Music className="w-4 h-4 text-zinc-500 m-auto" />}
            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center">{active && isPlaying ? <Pause className="w-4 h-4 text-white fill-white" /> : <Play className="w-4 h-4 text-white fill-white" />}</div>
          </button>
          <button type="button" onClick={() => play(idx)} className="min-w-0 flex-1 text-left cursor-pointer"><div className={`text-[13px] font-medium truncate ${active ? '' : 'text-zinc-100'}`} style={active ? { color: accentColor } : undefined}>{track.title}</div><div className="text-xs text-zinc-400 truncate mt-0.5">{track.user?.username}</div></button>
          <span className="text-xs text-zinc-400 tabular-nums shrink-0">{formatDuration(track.duration)}</span>
          <button type="button" onClick={() => onLike(track)} title={liked ? 'Убрать лайк' : 'Лайкнуть трек'} aria-label={liked ? 'Убрать лайк' : 'Лайкнуть трек'} aria-pressed={liked} className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] cursor-pointer" style={{ color: liked ? accentColor : '#a1a1aa' }}><Heart className="w-4 h-4" fill={liked ? 'currentColor' : 'none'} /></button>
          <button type="button" onClick={() => onDislike(track)} title="Не предлагать в моей волне (только на этом устройстве)" aria-label={`Не предлагать в моей волне: ${track.title}`} className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] cursor-pointer"><ThumbsDown className="w-4 h-4" /></button>
          <button type="button" onClick={openMenu} title="Действия с треком" aria-label={`Действия: ${track.title}`} className="w-7 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] hover:text-white cursor-pointer"><MoreHorizontal className="w-4 h-4" /></button>
          {!active && <button type="button" onClick={() => { setMenu(null); onRemoveIndex(idx); }} title="Убрать из очереди" aria-label={`Убрать из очереди: ${track.title}`} className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}
        </div>;
      })}
    </div>
    {menu && menuTrack && <TrackActionMenu track={menuTrack} x={menu.x} y={menu.y} liked={likedSet.has(menuTrack.id)} reposted={repostedSet.has(menuTrack.id)} playing={menu.index === currentIndex && isPlaying} onClose={() => setMenu(null)} onPlay={() => play(menu.index)} onLike={() => onLike(menuTrack)} onRepost={() => onRepost(menuTrack)} onDislike={() => onDislike(menuTrack)} onPlaylist={() => onPlaylist(menuTrack)} onArtist={menuTrack.user?.id ? () => onArtist(menuTrack.user.id) : undefined} onLyrics={() => onLyrics(menuTrack)} onNext={menu.index !== currentIndex && currentIndex >= 0 ? () => onPlayNext(menu.index) : undefined} onRemoveQueue={menu.index !== currentIndex ? () => onRemoveIndex(menu.index) : undefined} />}
  </aside>;
};

export const QueueDrawer: React.FC<QueueDrawerProps> = (props) => props.modern ? <QueueStudio {...props} /> : <ClassicQueue {...props} />;
