import React, { useId } from 'react';
import { mixWithWhite, normalizeHexColor } from '../../shared/customization';
import brandLogo from '../assets/driftune-logo.png';
import { useLogoAccent } from '../services/logoAccent';
import { useRecoloredLogo } from '../services/logoRecolor';

/**
 * Фирменный логотип Driftune (вариант «неон-волна» на тёмно-синем квадрате).
 * Акцентный цвет подсвечивается переменной/пропом `accent` — логотип живёт
 * в унисон с цветом интерфейса и меняется вместе с ним в «Оформлении».
 * Векторный вариант ниже — только запасной (нет canvas или акцент не в формате #rrggbb).
 */
export const APP_LOGO_WAVE_PATH =
  'M 112.0 404.0 C 112.7 404.0 114.7 404.1 116.0 404.2 C 117.3 404.3 118.7 404.4 120.0 404.5 C 121.3 404.6 122.7 404.5 124.0 404.5 C 125.3 404.5 126.7 404.5 128.0 404.5 C 129.3 404.5 130.7 404.5 132.0 404.5 C 133.3 404.5 134.7 404.5 136.0 404.5 C 137.3 404.5 138.7 404.5 140.0 404.5 C 141.3 404.5 138.7 406.6 144.0 404.5 C 149.3 402.4 166.0 396.4 172.0 392.2 C 178.0 388.0 178.0 393.1 180.0 379.2 C 182.0 365.4 180.7 333.3 184.0 308.8 C 187.3 284.3 193.3 246.4 200.0 232.0 C 206.7 217.6 219.3 224.0 224.0 222.5 C 228.7 221.0 226.7 222.7 228.0 222.8 C 229.3 222.9 230.0 222.7 232.0 223.0 C 234.0 223.3 236.0 222.7 240.0 224.7 C 244.0 226.7 251.3 208.5 256.0 235.0 C 260.7 261.5 264.7 339.0 268.0 383.6 C 271.3 428.3 269.3 480.1 276.0 503.0 C 282.7 525.9 302.0 518.0 308.0 521.0 C 314.0 524.0 310.7 521.0 312.0 521.0 C 313.3 521.0 312.7 521.7 316.0 521.0 C 319.3 520.3 327.3 519.1 332.0 517.0 C 336.7 514.9 341.3 510.4 344.0 508.2 C 346.7 506.1 346.7 505.7 348.0 504.0 C 349.3 502.3 350.7 513.7 352.0 498.0 C 353.3 482.3 351.3 470.5 356.0 409.8 C 360.7 349.2 373.3 180.5 380.0 134.0 C 386.7 87.5 392.0 131.5 396.0 131.0 C 400.0 130.5 402.0 130.8 404.0 131.0 C 406.0 131.2 404.7 130.2 408.0 132.0 C 411.3 133.8 419.3 111.2 424.0 141.5 C 428.7 171.8 432.7 265.5 436.0 313.7 C 439.3 361.9 442.0 410.5 444.0 430.6 C 446.0 450.7 446.0 432.7 448.0 434.3 C 450.0 435.9 452.0 438.7 456.0 440.5 C 460.0 442.3 468.7 444.2 472.0 445.0 C 475.3 445.8 474.7 445.0 476.0 445.0 C 477.3 445.0 478.7 445.0 480.0 445.0 C 481.3 445.0 482.7 445.2 484.0 445.0 C 485.3 444.8 484.0 445.8 488.0 444.0 C 492.0 442.2 504.0 437.0 508.0 434.0 C 512.0 431.0 509.3 445.5 512.0 426.0 C 514.7 406.5 521.3 336.4 524.0 317.0 C 526.7 297.6 526.0 311.6 528.0 309.5 C 530.0 307.4 532.7 305.9 536.0 304.5 C 539.3 303.1 544.7 301.6 548.0 301.0 C 551.3 300.4 554.0 300.9 556.0 300.9 C 558.0 300.9 559.3 301.0 560.0 301.0';

export const APP_LOGO_BG = { top: '#253c68', bottom: '#0f1f3d' } as const;

interface AppLogoProps {
  /** Размер стороны в px (логотип квадратный). */
  size?: number;
  /** Акцентный цвет волны: hex или CSS-переменная (по умолчанию — акцент интерфейса из uiCustomization). */
  accent?: string;
  className?: string;
  /** Неоновое свечение волны (для мелких размеров можно отключить). */
  glow?: boolean;
  title?: string;
}

export const AppLogo: React.FC<AppLogoProps> = ({
  size = 20,
  accent,
  className,
  glow = true,
  title,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ctxAccent = useLogoAccent();
  // Приоритет: явный prop → контекст (uiCustomization.accentColor) → фирменный акцент.
  // Фирменный синий остаётся спецкейсом: при нём рисуем оригинальный растровый арт без перекраски.
  const brandBlue = '#2f8df7';
  const effective = (accent && accent.trim()) || (ctxAccent && ctxAccent.trim()) || '#ff5500';
  const isBrand = effective.trim().toLowerCase() === brandBlue;
  const isHexAccent = /^#[0-9a-f]{6}$/i.test(effective.trim());
  // Другие hex-акценты: тот же растровый арт, перекрашенный через canvas (форма и свечение исходные).
  const recolored = useRecoloredLogo(!isBrand && isHexAccent ? effective.trim() : null);
  if (!isBrand && isHexAccent && recolored.status !== 'failed') {
    return (
      <img
        src={recolored.url ?? brandLogo}
        width={size}
        height={size}
        className={className}
        alt={title ?? ''}
        role={title ? 'img' : undefined}
        aria-hidden={title ? undefined : true}
        draggable={false}
        // Пока перекраска готовится (доли секунды), не показываем синий оригинал.
        style={{ width: size, height: size, visibility: recolored.url ? 'visible' : 'hidden' }}
      />
    );
  }
  if (isBrand) {
    // Растровый «01» с прозрачными углами — исходный арт, без векторной аппроксимации.
    return (
      <img
        src={brandLogo}
        width={size}
        height={size}
        className={className}
        alt={title ?? ''}
        role={title ? 'img' : undefined}
        aria-hidden={title ? undefined : true}
        draggable={false}
        style={{ width: size, height: size }}
      />
    );
  }
  const raw = effective;
  const isHex = /^#[0-9a-f]{6}$/i.test(raw);
  // hex → статические микшины; CSS-переменная → color-mix (следим за темой вживую)
  const base = isHex ? normalizeHexColor(raw) : raw;
  const waveTop = isHex ? mixWithWhite(base, 0.52) : `color-mix(in srgb, ${base} 48%, white)`;
  const waveMid = isHex ? mixWithWhite(base, 0.22) : `color-mix(in srgb, ${base} 78%, white)`;
  const glowSoft = base;
  const glowTight = isHex ? mixWithWhite(base, 0.38) : `color-mix(in srgb, ${base} 62%, white)`;
  const bgId = `applogo-bg-${uid}`;
  const waveId = `applogo-wave-${uid}`;
  const softId = `applogo-soft-${uid}`;
  const tightId = `applogo-tight-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 660 650"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={APP_LOGO_BG.top} />
          <stop offset="1" stopColor={APP_LOGO_BG.bottom} />
        </linearGradient>
        <linearGradient id={waveId} gradientUnits="userSpaceOnUse" x1="0" y1="100" x2="0" y2="545">
          <stop offset="0" stopColor={waveTop} />
          <stop offset="0.45" stopColor={waveMid} />
          <stop offset="1" stopColor={base} />
        </linearGradient>
        <filter id={softId} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="26" />
        </filter>
        <filter id={tightId} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      <rect width="660" height="650" rx="118" fill={`url(#${bgId})`} />
      {glow && (
        <path
          d={APP_LOGO_WAVE_PATH}
          fill="none"
          stroke={glowSoft}
          strokeWidth="42"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.5"
          filter={`url(#${softId})`}
        />
      )}
      {glow && (
        <path
          d={APP_LOGO_WAVE_PATH}
          fill="none"
          stroke={glowTight}
          strokeWidth="34"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.85"
          filter={`url(#${tightId})`}
        />
      )}
      <path
        d={APP_LOGO_WAVE_PATH}
        fill="none"
        stroke={`url(#${waveId})`}
        strokeWidth="30"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
