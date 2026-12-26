export interface ArtworkPalette {
  primary: string;
  secondary: string;
  highlight: string;
  glow: string;
  backdrop: string;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseRgbOrHex(color: string): [number, number, number] {
  const c = (color || '').trim();
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(c);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  const hex = c.replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  return [255, 85, 0];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360 / 360;
  if (s === 0) {
    const v = clampByte(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    clampByte(hue2rgb(p, q, hn + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, hn) * 255),
    clampByte(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

function boostVibrancy([r, g, b]: [number, number, number]): [number, number, number] {
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToRgb(h, Math.max(0.55, Math.min(0.92, s * 1.15)), Math.max(0.42, Math.min(0.62, l)));
}

export function buildFallbackPalette(baseColor = '#ff5500'): ArtworkPalette {
  const [r, g, b] = boostVibrancy(parseRgbOrHex(baseColor));
  const [h, s, l] = rgbToHsl(r, g, b);
  const [r2, g2, b2] = hslToRgb(h + 42, Math.max(0.5, s * 0.9), Math.max(0.32, l - 0.1));
  const [r3, g3, b3] = hslToRgb(h + 14, Math.min(1, s + 0.1), Math.min(0.76, l + 0.16));
  const [rd, gd, bd] = hslToRgb(h, Math.min(0.7, s), 0.12);

  return {
    primary: `rgb(${r}, ${g}, ${b})`,
    secondary: `rgb(${r2}, ${g2}, ${b2})`,
    highlight: `rgb(${r3}, ${g3}, ${b3})`,
    glow: `rgba(${r}, ${g}, ${b}, 0.52)`,
    backdrop: `rgb(${rd}, ${gd}, ${bd})`,
  };
}

export async function extractArtworkPalette(
  src?: string | null,
  fallbackColor = '#ff5500'
): Promise<ArtworkPalette> {
  if (!src || typeof document === 'undefined') {
    return buildFallbackPalette(fallbackColor);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 28;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(buildFallbackPalette(fallbackColor));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Cluster pixels into 12 hue buckets (each 30 deg) + average brightness/saturation
        const buckets = new Array(12).fill(null).map(() => ({
          weight: 0,
          rSum: 0,
          gSum: 0,
          bSum: 0,
        }));

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 128) continue;

          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 0.08 || l > 0.94) continue;
          const chromaWeight = 0.25 + s * 2.2 + (1 - Math.abs(l - 0.5)) * 0.4;
          if (s < 0.12) continue;

          const bucketIdx = Math.floor(((h % 360) + 360) % 360 / 30) % 12;
          const bkt = buckets[bucketIdx];
          bkt.weight += chromaWeight;
          bkt.rSum += r * chromaWeight;
          bkt.gSum += g * chromaWeight;
          bkt.bSum += b * chromaWeight;
        }

        const ranked = buckets
          .map((bkt, idx) => ({ ...bkt, idx }))
          .filter((bkt) => bkt.weight > 0)
          .sort((a, b) => b.weight - a.weight);

        if (ranked.length === 0) {
          resolve(buildFallbackPalette(fallbackColor));
          return;
        }

        const primaryRaw: [number, number, number] = [
          ranked[0].rSum / ranked[0].weight,
          ranked[0].gSum / ranked[0].weight,
          ranked[0].bSum / ranked[0].weight,
        ];
        const [r1, g1, b1] = boostVibrancy(primaryRaw);
        const [h1, s1, l1] = rgbToHsl(r1, g1, b1);

        // Pick a second distinct color bucket (>= 2 buckets away on the color wheel if possible)
        const distinctSecond = ranked.find((b) => {
          const dist = Math.min(
            Math.abs(b.idx - ranked[0].idx),
            12 - Math.abs(b.idx - ranked[0].idx)
          );
          return dist >= 2;
        });

        let r2: number;
        let g2: number;
        let b2: number;
        if (distinctSecond) {
          [r2, g2, b2] = boostVibrancy([
            distinctSecond.rSum / distinctSecond.weight,
            distinctSecond.gSum / distinctSecond.weight,
            distinctSecond.bSum / distinctSecond.weight,
          ]);
        } else {
          [r2, g2, b2] = hslToRgb(h1 + 48, Math.max(0.55, s1), Math.max(0.36, l1 - 0.08));
        }

        const [r3, g3, b3] = hslToRgb(
          (h1 + 12) % 360,
          Math.min(0.98, s1 + 0.08),
          Math.min(0.78, l1 + 0.16)
        );
        const [rd, gd, bd] = hslToRgb(h1, Math.min(0.75, s1), 0.11);

        resolve({
          primary: `rgb(${r1}, ${g1}, ${b1})`,
          secondary: `rgb(${r2}, ${g2}, ${b2})`,
          highlight: `rgb(${r3}, ${g3}, ${b3})`,
          glow: `rgba(${r1}, ${g1}, ${b1}, 0.52)`,
          backdrop: `rgb(${rd}, ${gd}, ${bd})`,
        });
      } catch {
        resolve(buildFallbackPalette(fallbackColor));
      }
    };
    img.onerror = () => resolve(buildFallbackPalette(fallbackColor));
    img.src = src;
  });
}

export async function extractArtworkGlow(src?: string | null, fallbackColor?: string): Promise<string> {
  if (fallbackColor) return fallbackColor;
  const palette = await extractArtworkPalette(src, '#ff5500');
  return palette.primary;
}

const wcagLuminance = ([r, g, b]: [number, number, number]): number => {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/** Контраст WCAG между двумя цветами (hex или rgb-строка). */
export function contrastRatio(a: string, b: string): number {
  const la = wcagLuminance(parseRgbOrHex(a));
  const lb = wcagLuminance(parseRgbOrHex(b));
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Текст поверх акцентной заливки (--on-accent): тёплый тёмный #14100d или белый —
 * whichever даёт больший контраст WCAG; если оба ниже 4.5:1 (например,
 * фиолетовый акцент: тёмный ≈4.47, белый ≈4.23) — чистый чёрный, у него на таких
 * акцентах контраст ≥4.5. Гарантирует ≥4.5:1 для любого акцента из пресетов.
 */
export function onAccentColor(accent: string): string {
  const dark = '#14100d';
  const white = '#ffffff';
  const ratioDark = contrastRatio(accent, dark);
  const ratioWhite = contrastRatio(accent, white);
  const best = ratioDark >= ratioWhite ? dark : white;
  const bestRatio = Math.max(ratioDark, ratioWhite);
  return bestRatio >= 4.5 ? best : '#000000';
}

/** Текст, который заведомо читается на сплошной заливке `bg`: тёмный на светлом акценте, белый на тёмном. */
export function readableTextOn(bg: string): string {
  const lum = wcagLuminance(parseRgbOrHex(bg));
  const contrastWhite = 1.05 / (lum + 0.05);
  const contrastDark = (lum + 0.05) / 0.05;
  return contrastWhite >= contrastDark ? '#ffffff' : '#1a0d00';
}
