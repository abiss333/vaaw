import React, { memo, type CSSProperties } from 'react';
import {
  contrastGuardFor,
  correctionFilterFor,
  gradientCssFor,
  type AppBackground,
} from '../../shared/background';
import { getHighResArtwork } from '../utils/format';

export interface AppBackgroundLayerProps {
  background: AppBackground;
  /** Обложка текущего трека для источника «track». */
  trackArtworkUrl?: string | null;
  /** Цвет подложки темы, пока картинка не выбрана/не загрузилась. */
  fallbackColor: string;
}

/**
 * Слой фона окна (блок 1): картинка → коррекция → эффект → затемнение.
 * Один на всё окно, pointer-events: none, под интерфейсом (z-index: -1
 * внутри изолированного .app-shell). Эффект рисует блок 2 в .app-bg-effect.
 */
export const AppBackgroundLayer: React.FC<AppBackgroundLayerProps> = memo(
  ({ background, trackArtworkUrl, fallbackColor }) => {
    const { source, position, correction, effect } = background;

    let imageSrc = '';
    if (source.kind === 'image' || source.kind === 'url') {
      imageSrc = source.src;
    } else if (source.kind === 'track') {
      imageSrc = trackArtworkUrl ? getHighResArtwork(trackArtworkUrl, 500) : '';
    }

    const isRaster = source.kind === 'image' || source.kind === 'url' || source.kind === 'track';
    const blurPad = correction.blur > 0 ? 1.08 : 1;
    const flipSx = position.flipX ? -1 : 1;
    const flipSy = position.flipY ? -1 : 1;
    const transform =
      position.fit === 'tile'
        ? `scale(${flipSx * blurPad}, ${flipSy * blurPad})`
        : `translate(${position.x}%, ${position.y}%) scale(${flipSx * (position.scale / 100) * blurPad}, ${flipSy * (position.scale / 100) * blurPad})`;

    const pictureStyle: CSSProperties = {
      backgroundColor: !isRaster ? (source.kind === 'color' ? source.color : fallbackColor) : fallbackColor,
      backgroundImage:
        source.kind === 'gradient'
          ? gradientCssFor(background)
          : isRaster && imageSrc
            ? `url("${imageSrc.replace(/"/g, '%22')}")`
            : undefined,
      backgroundSize:
        position.fit === 'tile'
          ? `${Math.max(10, position.scale)}% auto`
          : position.fit === 'contain'
            ? 'contain'
            : 'cover',
      backgroundPosition: position.fit === 'tile' ? '0 0' : `${50 + position.x}% ${50 + position.y}%`,
      backgroundRepeat: position.fit === 'tile' ? 'repeat' : 'no-repeat',
      transform,
      filter: correctionFilterFor(correction),
    };

    const guard = contrastGuardFor(background);
    const dimAlpha = 1 - (1 - correction.dim / 100) * (1 - guard.scrimAlpha);

    return (
      <div className="app-bg" data-app-background aria-hidden="true">
        <div className="app-bg-picture" style={pictureStyle} />
        <div className="app-bg-effect" data-effect={effect.kind} />
        {correction.vignette > 0 && (
          <div className="app-bg-vignette" style={{ opacity: correction.vignette / 100 }} />
        )}
        {correction.grain > 0 && (
          <div
            className="app-bg-grain"
            style={{ '--bg-grain-opacity': String((correction.grain / 100) * 0.4) } as CSSProperties}
          />
        )}
        <div className="app-bg-shade" style={{ '--bg-dim-alpha': String(dimAlpha) } as CSSProperties} />
      </div>
    );
  }
);
