import { describe, expect, it } from 'vitest';
import {
  clampEqualizerBands,
  computeEqualizerResponse,
  EQUALIZER_BANDS,
  EQUALIZER_PRESETS,
} from '../src/shared/equalizer';

describe('computeEqualizerResponse', () => {
  it('is flat for zero bands and for a disabled bank', () => {
    const flat = computeEqualizerResponse(new Array(10).fill(0), true);
    const off = computeEqualizerResponse(EQUALIZER_PRESETS.find(p => p.id === 'bass')!.bands, false);
    expect(Math.max(...flat.db)).toBeLessThanOrEqual(0.01);
    expect(Math.min(...flat.db)).toBeGreaterThanOrEqual(-0.01);
    expect(Math.max(...off.db)).toBeLessThanOrEqual(0.01);
    expect(Math.min(...off.db)).toBeGreaterThanOrEqual(-0.01);
  });

  it('boosts lows around 32-64 Hz for the bass preset and accounts for headroom', () => {
    const bass = EQUALIZER_PRESETS.find(p => p.id === 'bass')!;
    const { freqs, db } = computeEqualizerResponse(bass.bands, true);
    const boost = Math.max(...bass.bands);
    expect(Math.max(...db)).toBeGreaterThan(boost - 1.5);
    expect(Math.max(...db)).toBeLessThanOrEqual(boost + 4);
    expect(db[0]).toBeGreaterThan(boost - 2);
    // A mid band with no boost stays near 0 dB.
    const midIndex = freqs.findIndex(f => f >= 400 && f <= 700);
    expect(Math.abs(db[midIndex])).toBeLessThan(2);
  });

  it('doubles frequency per sample octave-ish and always clamps to 20..20000 Hz', () => {
    const { freqs } = computeEqualizerResponse([3, 0, 0, 0, 0, 0, 0, 0, 0, -3], true);
    expect(freqs[0]).toBeCloseTo(20, 0);
    expect(freqs[freqs.length - 1]).toBeCloseTo(20000, 0);
    for (let i = 1; i < freqs.length; i++) expect(freqs[i]).toBeGreaterThan(freqs[i - 1]);
  });

  it('clampEqualizerBands bounds NaN and out-of-range values', () => {
    expect(clampEqualizerBands([99, Number.NaN, -99])).toEqual([12, 0, -12, 0, 0, 0, 0, 0, 0, 0]);
    expect(clampEqualizerBands([])).toHaveLength(EQUALIZER_BANDS.length);
  });
});
