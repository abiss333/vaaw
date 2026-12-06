import { startTrackDrag } from '../utils/trackDrag';
import React, { useState } from 'react';
import { Maximize2, Minimize2, Music, Play, Trash2, X } from 'lucide-react';
import type { ScTrack } from '../../shared/types';
import { formatDuration, getHighResArtwork } from '../utils/format';

interface QueueDrawerProps {
  open: boolean;
  queue: ScTrack[];
  currentIndex: number;
  accentColor: string;
  onSelectIndex: (idx: number) => void;
  onRemoveIndex: (idx: number) => void;
  onClearUpcoming: () => void;
  onClose: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({
  open,
  queue,
  currentIndex,
  accentColor,
  onSelectIndex,
  onRemoveIndex,
  onClearUpcoming,
  onClose,
}) => {
  const [ultraWide, setUltraWide] = useState(false);

  if (!open) return null;

  return (
    <aside
      className={`${
        ultraWide ? 'w-[74vw] max-w-[1080px]' : 'w-[420px] min-[1280px]:w-[520px] max-w-[62vw]'
      } max-[1099px]:fixed max-[1099px]:right-0 max-[1099px]:top-12 max-[1099px]:bottom-[92px] max-[1099px]:z-40 max-[1099px]:bg-[#0c0c12] max-[1099px]:shadow-[-12px_0_32px_rgba(0,0,0,0.5)] shrink-0 border-l border-white/[0.08] bg-[#0c0c12]/95 flex flex-col select-none transition-[width] duration-200`}
    >
      <div className="h-12 px-4 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
          Очередь воспроизведения
        </span>
        <div className="flex items-center gap-1.5">
          {queue.length > currentIndex + 1 && (
            <button
              type="button"
              onClick={onClearUpcoming}
              className="text-[11px] text-zinc-300 hover:text-white px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] transition cursor-pointer"
            >
              Очистить далее
            </button>
          )}
          <button
            type="button"
            onClick={() => setUltraWide((v) => !v)}
            title={ultraWide ? 'Обычная ширина очереди' : 'Расширить очередь максимально'}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            {ultraWide ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
        {queue.length === 0 ? (
          <div className="text-center py-12 px-4 text-xs text-zinc-500">
            Очередь пуста. Нажмите на любой трек для воспроизведения.
          </div>
        ) : (
          queue.map((track, idx) => {
            const isActive = idx === currentIndex;
            const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url);
            return (
              <div
                key={`${track.id}-${idx}`}
                draggable
                onDragStart={(event) => startTrackDrag(event, track)}
                style={
                  isActive
                    ? {
                        backgroundColor: `${accentColor}1f`,
                        borderColor: `${accentColor}66`,
                      }
                    : undefined
                }
                className={`group flex items-center gap-3 px-3 py-2 rounded-xl border transition ${
                  isActive
                    ? ''
                    : 'bg-white/[0.015] hover:bg-white/[0.05] wc-row-border'
                }`}
              >

                <button
                  type="button"
                  onClick={() => onSelectIndex(idx)}
                  className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-800 border border-white/[0.08] cursor-pointer"
                >
                  {art ? (
                    <img
                      src={art}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Music className="w-4 h-4 text-zinc-500 m-auto" />
                  )}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center">
                    <Play className="w-4 h-4 text-white fill-white" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectIndex(idx)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div
                    className={`text-[13px] font-medium truncate ${isActive ? '' : 'text-zinc-100'}`}
                    style={isActive ? { color: accentColor } : undefined}
                  >
                    {track.title}
                  </div>
                  <div className="text-xs text-zinc-400 truncate mt-0.5 flex items-center gap-1.5">
                    <span className="truncate">{track.user?.username}</span>

                  </div>
                </button>

                <span className="text-xs text-zinc-400 tabular-nums shrink-0 w-10 text-right">
                  {formatDuration(track.duration)}
                </span>

                {(
                  <button
                    type="button"
                    disabled={isActive}
                    onClick={() => onRemoveIndex(idx)}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-white/[0.06] opacity-0 group-hover:opacity-100 disabled:invisible transition cursor-pointer shrink-0"
                    title="Убрать из очереди"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
