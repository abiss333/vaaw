import React, { useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { ArtworkPalette } from '../utils/color';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

interface VolumeSliderProps {
  volume: number;
  isMuted?: boolean;
  accentColor: string;
  palette?: ArtworkPalette | null;
  widthClassName?: string;
  showPercent?: boolean;
  compact?: boolean;
  onChange: (nextVolume: number) => void;
  onToggleMute: () => void;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export const VolumeSlider: React.FC<VolumeSliderProps> = ({
  volume,
  isMuted = false,
  accentColor,
  palette,
  widthClassName = 'w-28',
  showPercent = false,
  compact = false,
  onChange,
  onToggleMute,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [hovering, setHovering] = useState(false);

  const effectiveVol = isMuted ? 0 : clamp(volume, 0, 1);
  const pct = Math.round(effectiveVol * 100);

  const fillGrad = palette
    ? `linear-gradient(90deg, ${palette.primary}, ${palette.secondary}, ${palette.highlight})`
    : `linear-gradient(90deg, ${accentColor}, var(--wc-accent-light))`;
  const glowColor = palette ? palette.glow : `${accentColor}66`;

  const applyFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const next = clamp((clientX - rect.left) / rect.width, 0, 1);
    onChange(Number(next.toFixed(2)));
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const step = e.deltaY < 0 ? 0.04 : -0.04;
    onChange(clamp(Number((effectiveVol + step).toFixed(2)), 0, 1));
  };

  return (
    <Tooltip label={t('player.volumeTitle', { pct })}><div
      onWheel={handleWheel}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
     
      className={`app-no-drag flex items-center gap-2 rounded-xl transition ${
        compact ? 'px-1.5 py-0.5' : 'px-2 py-1'
      } ${hovering || dragging ? 'bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)]' : ''}`}
    >
      <Tooltip label={effectiveVol > 0 ? t('player.volumeMute') : t('player.volumeUnmute')}><button
        aria-label={effectiveVol > 0 ? t('player.volumeMute') : t('player.volumeUnmute')}
        type="button"
        onClick={onToggleMute}
        className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-300 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] transition cursor-pointer shrink-0"
      >
        {effectiveVol === 0 ? (
          <VolumeX className="w-4 h-4 text-rose-400" />
        ) : (
          <Volume2 className="w-4 h-4" />
        )}
      </button></Tooltip>

      {/* Spacious interactive track zone */}
      <div
        ref={trackRef}
        role="slider"
        aria-label={t('player.nowPlayingVolumeAria')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
          applyFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (dragging) {
            applyFromClientX(e.clientX);
          }
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className={`relative ${widthClassName} h-7 flex items-center cursor-pointer select-none touch-none`}
      >
        <div
          className={`relative w-full rounded-full bg-[color-mix(in_srgb,var(--wc-accent)_30%,transparent)] overflow-hidden transition-all ${
            hovering || dragging ? 'h-2.5' : 'h-2'
          }`}
        >
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{
              width: `${pct}%`,
              background: fillGrad,
              boxShadow: `0 0 10px ${glowColor}`,
            }}
          />
        </div>

        {/* Tactile thumb handle */}
        <div
          style={{
            left: `calc(${pct}% - 6px)`,
            boxShadow: `0 0 10px ${glowColor}`,
          }}
          className={`pointer-events-none absolute w-3 h-3 rounded-full bg-white border border-black/20 transition-transform ${
            hovering || dragging ? 'scale-110 opacity-100' : 'scale-90 opacity-85'
          }`}
        />
      </div>

      {showPercent && (
        <span className="w-8 text-right text-[11px] text-zinc-300/85 tabular-nums shrink-0">
          {pct}%
        </span>
      )}
    </div></Tooltip>
  );
};
