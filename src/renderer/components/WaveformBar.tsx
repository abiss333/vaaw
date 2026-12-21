import React, { useEffect, useMemo, useRef, useState } from 'react';
import { hexToRgba, mixWithWhite, type WaveformStyle } from '../../shared/customization';
import type { ScWaveformData } from '../../shared/types';
import { formatDuration } from '../utils/format';
import { downsampleWaveform } from '../utils/waveform';
import { t } from '../../i18n';

interface WaveformBarProps {
  waveform: ScWaveformData | null;
  currentMs: number;
  durationMs: number;
  bufferedRatio: number;
  accentColor?: string;
  gradientColors?: [string, string, string];
  height?: number;
  mirrored?: boolean;
  variant?: WaveformStyle;
  onSeek: (targetMs: number) => void;
  /** false — статичная волна (превью в Студии): без слайдера, hover и пунктов перемотки. */
  seekable?: boolean;
}

export const WaveformBar: React.FC<WaveformBarProps> = ({
  waveform,
  currentMs,
  durationMs,
  bufferedRatio,
  accentColor = '#ff5500',
  gradientColors,
  height = 38,
  mirrored = true,
  variant = 'mirrored',
  onSeek,
  seekable = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(460);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setWidth(Math.floor(entry.contentRect.width));
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const barStep = 4; // 2.5px bar + 1.5px gap
  const barCount = Math.max(24, Math.floor(width / barStep));

  const bars = useMemo(() => {
    if (!waveform?.samples?.length) {
      // Smooth fallback wave while waveform JSON loads
      return Array.from({ length: barCount }, (_, i) => {
        const wave = 0.35 + Math.abs(Math.sin(i * 0.27)) * 0.45 + Math.abs(Math.cos(i * 0.13)) * 0.2;
        return Math.min(1, wave);
      });
    }
    return downsampleWaveform(waveform.samples, barCount);
  }, [waveform, barCount]);

  const progressRatio = durationMs > 0 ? Math.min(1, Math.max(0, currentMs / durationMs)) : 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const activeGrad = gradientColors
      ? ctx.createLinearGradient(0, 0, width, 0)
      : ctx.createLinearGradient(0, 0, 0, height);
    if (gradientColors) {
      activeGrad.addColorStop(0, gradientColors[0]);
      activeGrad.addColorStop(0.55, gradientColors[1]);
      activeGrad.addColorStop(1, gradientColors[2]);
    } else {
      activeGrad.addColorStop(0, mixWithWhite(accentColor, 0.28));
      activeGrad.addColorStop(0.68, accentColor);
      activeGrad.addColorStop(1, hexToRgba(accentColor, 0.72));
    }

    if (variant === 'minimal') {
      const trackY = Math.round(height / 2 - 2.5);
      const trackH = 5;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.roundRect(0, trackY, width, trackH, 99);
      ctx.fill();

      if (bufferedRatio > 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
        ctx.beginPath();
        ctx.roundRect(0, trackY, Math.round(width * Math.min(1, bufferedRatio)), trackH, 99);
        ctx.fill();
      }

      const playedW = Math.round(width * progressRatio);
      if (playedW > 0) {
        const horizGrad = ctx.createLinearGradient(0, 0, width, 0);
        if (gradientColors) {
          horizGrad.addColorStop(0, gradientColors[0]);
          horizGrad.addColorStop(0.55, gradientColors[1]);
          horizGrad.addColorStop(1, gradientColors[2]);
        } else {
          horizGrad.addColorStop(0, accentColor);
          horizGrad.addColorStop(1, mixWithWhite(accentColor, 0.32));
        }
        ctx.fillStyle = horizGrad;
        ctx.beginPath();
        ctx.roundRect(0, trackY, playedW, trackH, 99);
        ctx.fill();
      }

      if (hoverRatio !== null) {
        const hx = Math.round(hoverRatio * width);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(hx, height / 2, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    const useMirrored = variant === 'mirrored' && mirrored;
    const topSectionH = useMirrored ? Math.floor(height * 0.7) : height - 2;
    const mirrorSectionH = useMirrored ? height - topSectionH - 2 : 0;
    const barW = 2.4;

    bars.forEach((amp, idx) => {
      const x = idx * barStep;
      const ratio = idx / bars.length;
      const barH = Math.max(3, Math.round(amp * topSectionH));
      const y = topSectionH - barH;

      const isPlayed = ratio <= progressRatio;
      const isHovered =
        hoverRatio !== null &&
        ((hoverRatio > progressRatio && ratio > progressRatio && ratio <= hoverRatio) ||
          (hoverRatio < progressRatio && ratio >= hoverRatio && ratio <= progressRatio));
      const isBuffered = ratio <= bufferedRatio;

      if (isPlayed) {
        ctx.fillStyle = activeGrad;
      } else if (isHovered) {
        ctx.fillStyle = hexToRgba(accentColor, 0.55);
      } else if (isBuffered) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 1.2);
      ctx.fill();

      if (useMirrored && mirrorSectionH > 2) {
        const refH = Math.max(2, Math.round(amp * mirrorSectionH));
        ctx.fillStyle = isPlayed
          ? hexToRgba(accentColor, 0.34)
          : isHovered
            ? hexToRgba(accentColor, 0.22)
            : 'rgba(255, 255, 255, 0.08)';
        ctx.beginPath();
        ctx.roundRect(x, topSectionH + 2, barW, refH, 1);
        ctx.fill();
      }
    });

    if (hoverRatio !== null) {
      const hx = Math.round(hoverRatio * width);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fillRect(hx, 0, 1.5, height);
    }
  }, [
    bars,
    width,
    height,
    progressRatio,
    hoverRatio,
    bufferedRatio,
    accentColor,
    gradientColors,
    mirrored,
    variant,
  ]);

  const ratioFromClientX = (clientX: number): number => {
    const el = containerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!seekable || durationMs <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    const ratio = ratioFromClientX(e.clientX);
    setHoverRatio(ratio);
    onSeek(Math.round(ratio * durationMs));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!seekable) return;
    const ratio = ratioFromClientX(e.clientX);
    setHoverRatio(ratio);
    if (isDragging && durationMs > 0) {
      onSeek(Math.round(ratio * durationMs));
    }
  };

  const handlePointerUp = () => {
    if (!seekable) return;
    setIsDragging(false);
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full select-none ${seekable ? 'cursor-pointer group' : ''}`}
      style={{ height }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        if (!seekable) return;
        setIsDragging(false);
        setHoverRatio(null);
      }}
      role={seekable ? 'slider' : 'img'}
      aria-label={seekable ? t('player.seekWaveAria') : t('settings.previewWaveAria')}
      {...(seekable
        ? {
            'aria-valuemin': 0,
            'aria-valuemax': durationMs,
            'aria-valuenow': Math.round(currentMs),
          }
        : {})}
    >
      <canvas ref={canvasRef} className="block w-full h-full" data-waveform-variant={variant} />
      {seekable && hoverRatio !== null && durationMs > 0 && (
        <div
          className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-zinc-900/95 border border-white/10 px-1.5 py-0.5 text-[11px] font-medium text-zinc-100 shadow-lg tabular-nums"
          style={{ left: `${Math.max(4, Math.min(96, hoverRatio * 100))}%` }}
        >
          {formatDuration(hoverRatio * durationMs)}
        </div>
      )}
    </div>
  );
};
