import type { EqualizerSettings } from './types';

export interface EqualizerBandMeta {
  freq: number;
  label: string;
  type: 'lowshelf' | 'peaking' | 'highshelf';
}

export const EQUALIZER_BANDS: EqualizerBandMeta[] = [
  { freq: 32, label: '32', type: 'lowshelf' },
  { freq: 64, label: '64', type: 'peaking' },
  { freq: 125, label: '125', type: 'peaking' },
  { freq: 250, label: '250', type: 'peaking' },
  { freq: 500, label: '500', type: 'peaking' },
  { freq: 1000, label: '1K', type: 'peaking' },
  { freq: 2000, label: '2K', type: 'peaking' },
  { freq: 4000, label: '4K', type: 'peaking' },
  { freq: 8000, label: '8K', type: 'peaking' },
  { freq: 16000, label: '16K', type: 'highshelf' },
];

export interface EqualizerPreset {
  id: string;
  name: string;
  description: string;
  bands: number[];
}

export const EQUALIZER_PRESETS: EqualizerPreset[] = [
  {
    id: 'flat',
    name: 'Ровный (Flat)',
    description: 'Оригинальное звучание без окраски',
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'bass',
    name: 'Bass Boost / Phonk',
    description: 'Плотный саб-бас и ударные',
    bands: [7, 6.5, 5, 2.5, 0, -1, 0, 1.5, 2.5, 3],
  },
  {
    id: 'hiphop',
    name: 'Hip-Hop & Rap',
    description: 'Глубокий низ и чёткая подача вокала',
    bands: [5.5, 5, 3.5, 1, -1, -1, 1.5, 2.5, 3.5, 4],
  },
  {
    id: 'electronic',
    name: 'Electronic / EDM',
    description: 'Выразительный бас и яркие верха',
    bands: [5, 4.5, 2.5, 0, -2, 1, 2.5, 4, 5, 5.5],
  },
  {
    id: 'dnb',
    name: 'Drum & Bass / Garage',
    description: 'Панчевый мидбас и хрустящие хэты',
    bands: [6, 5.5, 3, 0, -1.5, 0.5, 2, 3.5, 4.5, 4],
  },
  {
    id: 'rock',
    name: 'Rock / Metal',
    description: 'Энергичные гитары, бочка и тарелки',
    bands: [4.5, 3.5, 2, -1, -2.5, -1, 2.5, 4, 5, 4.5],
  },
  {
    id: 'pop',
    name: 'Pop',
    description: 'Сбалансированная середина и чистый голос',
    bands: [-1, 1.5, 3.5, 4, 2.5, 0, -1, 1, 2.5, 3],
  },
  {
    id: 'lofi',
    name: 'Lo-Fi / Ambient',
    description: 'Тёплое мягкое звучание без резкости',
    bands: [3, 2.5, 1.5, 1, 0.5, -1.5, -2.5, -3, -4, -5],
  },
  {
    id: 'vocal',
    name: 'Вокал / Подкаст',
    description: 'Разборчивая речь и минимум гула',
    bands: [-4, -3, -1.5, 1, 3.5, 4.5, 4, 2.5, 0.5, -1],
  },
  {
    id: 'jazz',
    name: 'Jazz / Acoustic',
    description: 'Живые инструменты и тёплый объём',
    bands: [2.5, 2, 1, 1.5, -1, 1, 2.5, 2, 2.5, 3],
  },
];

export function createDefaultEqualizerSettings(): EqualizerSettings {
  return {
    enabled: false,
    presetId: 'flat',
    bands: [...EQUALIZER_PRESETS[0].bands],
  };
}

export function clampEqualizerBands(bands?: number[]): number[] {
  const count = EQUALIZER_BANDS.length;
  if (!Array.isArray(bands) || bands.length === 0) {
    return new Array<number>(count).fill(0);
  }
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const val = Number(bands[i] ?? 0);
    const clamped = Number.isFinite(val) ? Math.max(-12, Math.min(12, val)) : 0;
    out.push(Math.round(clamped * 10) / 10);
  }
  return out;
}

export function getEqualizerPreset(presetId: string): EqualizerPreset | undefined {
  return EQUALIZER_PRESETS.find((p) => p.id === presetId);
}

export const EQ_PEAKING_Q = 1.15;
export const EQ_SHELF_Q = 0.7;
export const EQ_RESPONSE_SAMPLES = 72;
export const EQ_RESPONSE_MIN_HZ = 20;
export const EQ_RESPONSE_MAX_HZ = 20000;

// RBJ biquad coefficients, normalized to a0 = 1 (matches the Web Audio filters in the app).
interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function biquadCoeffs(type: EqualizerBandMeta['type'], freq: number, gainDb: number, sampleRate: number): BiquadCoeffs {
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * freq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const Q = type === 'peaking' ? EQ_PEAKING_Q : EQ_SHELF_Q;
  if (type === 'peaking') {
    const alpha = sinW0 / (2 * Q);
    const a0 = 1 + alpha / A;
    return {
      b0: (1 + alpha * A) / a0,
      b1: (-2 * cosW0) / a0,
      b2: (1 - alpha * A) / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha / A) / a0,
    };
  }
  const alpha = sinW0 / 2 * Math.sqrt((A + 1 / A) * (1 / Q - 1) + 2);
  if (type === 'lowshelf') {
    const sq = 2 * Math.sqrt(A) * alpha;
    const a0 = (A + 1) + (A - 1) * cosW0 + sq;
    return {
      b0: (A * ((A + 1) - (A - 1) * cosW0 + sq)) / a0,
      b1: (2 * A * ((A - 1) - (A + 1) * cosW0)) / a0,
      b2: (A * ((A + 1) - (A - 1) * cosW0 - sq)) / a0,
      a1: (-2 * ((A - 1) + (A + 1) * cosW0)) / a0,
      a2: (((A + 1) + (A - 1) * cosW0 - sq)) / a0,
    };
  }
  // highshelf
  const sq = 2 * Math.sqrt(A) * alpha;
  const a0 = (A + 1) - (A - 1) * cosW0 + sq;
  return {
    b0: (A * ((A + 1) + (A - 1) * cosW0 + sq)) / a0,
    b1: (-2 * A * ((A - 1) + (A + 1) * cosW0)) / a0,
    b2: (A * ((A + 1) + (A - 1) * cosW0 - sq)) / a0,
    a1: (2 * ((A - 1) - (A + 1) * cosW0)) / a0,
    a2: (((A + 1) - (A - 1) * cosW0 - sq)) / a0,
  };
}

function biquadMagnitude(c: BiquadCoeffs, freq: number, sampleRate: number): number {
  const w = (2 * Math.PI * freq) / sampleRate;
  const cosW = Math.cos(w);
  const cos2W = Math.cos(2 * w);
  const sinW = Math.sin(w);
  const sin2W = Math.sin(2 * w);
  const numReal = c.b0 + c.b1 * cosW + c.b2 * cos2W;
  const numImag = -(c.b1 * sinW + c.b2 * sin2W);
  const denReal = 1 + c.a1 * cosW + c.a2 * cos2W;
  const denImag = -(c.a1 * sinW + c.a2 * sin2W);
  const numMag = Math.hypot(numReal, numImag);
  const denMag = Math.hypot(denReal, denImag);
  return denMag === 0 ? 1 : numMag / denMag;
}

/** Combined magnitude response of the filter bank (the audible filter shape, without the internal auto-headroom gain), in dB, log-scaled over EQ_RESPONSE_SAMPLES points. */
export function computeEqualizerResponse(bands: number[], enabled: boolean, sampleRate = 44100): { freqs: number[]; db: number[] } {
  const clamped = clampEqualizerBands(bands);
  const ratio = Math.pow(EQ_RESPONSE_MAX_HZ / EQ_RESPONSE_MIN_HZ, 1 / (EQ_RESPONSE_SAMPLES - 1));
  const freqs: number[] = [];
  const coeffs = EQUALIZER_BANDS.map((meta, i) => ({ meta, c: biquadCoeffs(meta.type, meta.freq, enabled ? clamped[i] ?? 0 : 0, sampleRate) }));
  const db: number[] = [];
  for (let i = 0; i < EQ_RESPONSE_SAMPLES; i++) {
    const freq = EQ_RESPONSE_MIN_HZ * Math.pow(ratio, i);
    let magnitude = 1;
    for (const { c } of coeffs) magnitude *= biquadMagnitude(c, freq, sampleRate);
    freqs.push(freq);
    db.push(20 * Math.log10(Math.max(magnitude, 1e-6)));
  }
  return { freqs, db };
}
