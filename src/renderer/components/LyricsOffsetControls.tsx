import React from 'react';
import { LYRICS_OFFSET_STEP_MS } from '../utils/lyricsOffset';

interface LyricsOffsetControlsProps {
  offsetMs: number;
  onChange: (nextMs: number) => void;
}

function formatOffset(ms: number): string {
  const sign = ms > 0 ? '+' : '−';
  return `${sign}${(Math.abs(ms) / 1000).toFixed(1)} с`;
}

/** Ручная подстройка синхронного текста для этого трека: −0.5 с / +0.5 с. */
export const LyricsOffsetControls: React.FC<LyricsOffsetControlsProps> = ({ offsetMs, onChange }) => {
  const step = LYRICS_OFFSET_STEP_MS;
  const adjust = (delta: number) => onChange(offsetMs + delta);
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Подстройка текста песни">
      <button
        type="button"
        onClick={() => adjust(-step)}
        className="h-6 px-2 rounded-md text-[11px] font-semibold text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] border border-white/[0.08] cursor-pointer transition tabular-nums"
        aria-label="Текст на 0,5 секунды раньше"
      >
        −0.5 с
      </button>
      <button
        type="button"
        onClick={() => onChange(0)}
        className={`h-6 px-2 rounded-md text-[11px] font-semibold tabular-nums cursor-pointer transition border ${
          offsetMs === 0
            ? 'text-[color:var(--text-muted)] border-transparent cursor-default'
            : 'text-zinc-300 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] border-white/[0.08]'
        }`}
        aria-label="Сбросить подстройку текста"
        title={offsetMs === 0 ? 'Подстройка не задана' : 'Нажмите, чтобы сбросить'}
        disabled={offsetMs === 0}
      >
        {offsetMs === 0 ? '±0.0' : formatOffset(offsetMs)}
      </button>
      <button
        type="button"
        onClick={() => adjust(step)}
        className="h-6 px-2 rounded-md text-[11px] font-semibold text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_15%,transparent)] border border-white/[0.08] cursor-pointer transition tabular-nums"
        aria-label="Текст на 0,5 секунды позже"
      >
        +0.5 с
      </button>
    </div>
  );
};
