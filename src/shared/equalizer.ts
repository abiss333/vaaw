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
