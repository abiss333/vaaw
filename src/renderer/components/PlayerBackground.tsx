import React, { memo, useEffect, useState } from 'react';
import {
  normalizePlayerBackgroundDim,
  type PlayerBackground as PlayerBackgroundVariant,
} from '../../shared/customization';
import {
  buildFallbackPalette,
  extractArtworkPalette,
  type ArtworkPalette,
} from '../utils/color';
import { getHighResArtwork } from '../utils/format';

export interface PlayerBackgroundProps {
  /** URL обложки трека (сырой, без размера). */
  artworkUrl?: string | null;
  variant: PlayerBackgroundVariant;
  /** Затемнение 0..80 процентов. */
  dim: number;
  accentColor: string;
  className?: string;
}

/**
 * Фон большого плеера (блок H). Четыре варианта:
 * - blur: уменьшенная копия обложки (300px), растянута и размыта один раз
 *   статично (без пересчёта на каждый кадр) + затемняющий слой;
 * - gradient: градиент из палитры обложки + затемнение;
 * - aurora: тёмная база + два мягких светящихся пятна (анимация только при
 *   prefers-reduced-motion: no-preference, см. styles.css) + затемнение;
 * - solid: ничего (подложка --bg-base корня плеера).
 * Палитра для gradient/aurora берётся из extractArtworkPalette с фолбэком
 * на акцентный цвет, пока обложка не загрузилась или недоступна по CORS.
 */
export const PlayerBackground: React.FC<PlayerBackgroundProps> = memo(
  ({ artworkUrl, variant, dim, accentColor, className }) => {
    const smallArt = artworkUrl ? getHighResArtwork(artworkUrl, 300) : null;
    const [palette, setPalette] = useState<ArtworkPalette>(() => buildFallbackPalette(accentColor));

    useEffect(() => {
      if (variant !== 'gradient' && variant !== 'aurora') return;
      let cancelled = false;
      setPalette(buildFallbackPalette(accentColor));
      void extractArtworkPalette(smallArt, accentColor).then((pal) => {
        if (!cancelled) setPalette(pal);
      });
      return () => {
        cancelled = true;
      };
    }, [smallArt, variant, accentColor]);

    if (variant === 'solid') return null;

    const dimPercent = normalizePlayerBackgroundDim(dim);
    const dimOverlay = (
      <div
        className="absolute inset-0"
        style={{ backgroundColor: `rgba(3, 3, 8, ${dimPercent / 100})` }}
      />
    );

    if (variant === 'blur') {
      return (
        <div aria-hidden="true" className={`absolute inset-0 overflow-hidden pointer-events-none ${className ?? ''}`}>
          {smallArt && (
            <img
              src={smallArt}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover blur-2xl scale-125"
            />
          )}
          {dimOverlay}
        </div>
      );
    }

    if (variant === 'gradient') {
      return (
        <div aria-hidden="true" className={`absolute inset-0 overflow-hidden pointer-events-none ${className ?? ''}`}>
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(155deg, ${palette.backdrop} 0%, ${palette.primary} 58%, ${palette.secondary} 118%)`,
            }}
          />
          {dimOverlay}
        </div>
      );
    }

    // aurora
    return (
      <div aria-hidden="true" className={`absolute inset-0 overflow-hidden pointer-events-none ${className ?? ''}`}>
        <div
          className="absolute inset-0"
          style={{ background: `linear-gradient(160deg, ${palette.backdrop} 0%, #07070d 72%)` }}
        />
        <div
          className="player-aurora-blob absolute -top-1/4 -left-1/6 w-3/5 h-3/4 rounded-full blur-3xl opacity-50"
          style={{ background: `radial-gradient(closest-side, ${palette.primary}, transparent)` }}
        />
        <div
          className="player-aurora-blob-alt absolute -bottom-1/3 -right-1/8 w-1/2 h-2/3 rounded-full blur-3xl opacity-40"
          style={{ background: `radial-gradient(closest-side, ${palette.secondary}, transparent)` }}
        />
        {dimOverlay}
      </div>
    );
  }
);
PlayerBackground.displayName = 'PlayerBackground';
