import { describe, expect, it } from 'vitest';
import {
  EQUALIZER_BANDS,
  EQUALIZER_CUSTOM_PRESET_ID,
  EQUALIZER_PRESETS,
  clampEqualizerBands,
  computeEqualizerResponse,
  createDefaultEqualizerSettings,
  getEqualizerPreset,
  normalizeEqualizerSettings,
} from '../src/shared/equalizer';

describe('equalizer: bands and presets', () => {
  it('has 10 bands from 32 Hz to 16 kHz, shelf at the edges', () => {
    expect(EQUALIZER_BANDS).toHaveLength(10);
    expect(EQUALIZER_BANDS[0]).toMatchObject({ freq: 32, type: 'lowshelf' });
    expect(EQUALIZER_BANDS[9]).toMatchObject({ freq: 16000, type: 'highshelf' });
    const freqs = EQUALIZER_BANDS.map((b) => b.freq);
    expect(freqs).toEqual([...freqs].sort((a, b) => a - b));
  });

  it('every preset has 10 bands inside ±12 dB and the flat preset is silent', () => {
    expect(EQUALIZER_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const preset of EQUALIZER_PRESETS) {
      expect(preset.bands, preset.id).toHaveLength(10);
      for (const gain of preset.bands) {
        expect(Math.abs(gain), preset.id).toBeLessThanOrEqual(12);
      }
    }
    expect(getEqualizerPreset('flat')?.bands.every((g) => g === 0)).toBe(true);
    expect(getEqualizerPreset('nope')).toBeUndefined();
  });

  it('default settings: disabled, flat preset, zero bands', () => {
    const def = createDefaultEqualizerSettings();
    expect(def.enabled).toBe(false);
    expect(def.presetId).toBe('flat');
    expect(def.bands).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('equalizer: clamping and normalization', () => {
  it('clampEqualizerBands pads, clamps and rounds to 0.1', () => {
    expect(clampEqualizerBands(undefined)).toEqual(new Array(10).fill(0));
    expect(clampEqualizerBands([])).toEqual(new Array(10).fill(0));
    expect(clampEqualizerBands([20, -30, Number.NaN, 1.26])).toEqual([12, -12, 0, 1.3, 0, 0, 0, 0, 0, 0]);
  });

  it('normalizeEqualizerSettings defaults garbage and keeps valid values', () => {
    expect(normalizeEqualizerSettings(undefined)).toEqual(createDefaultEqualizerSettings());
    expect(normalizeEqualizerSettings('bass')).toEqual(createDefaultEqualizerSettings());
    const raw = normalizeEqualizerSettings({ enabled: true, presetId: EQUALIZER_CUSTOM_PRESET_ID, bands: [3, 99] });
    expect(raw.enabled).toBe(true);
    expect(raw.presetId).toBe(EQUALIZER_CUSTOM_PRESET_ID);
    expect(raw.bands[0]).toBe(3);
    expect(raw.bands[1]).toBe(12);
    // enabled must be strictly boolean true; truthy strings do not switch EQ on.
    expect(normalizeEqualizerSettings({ enabled: 'yes' }).enabled).toBe(false);
  });
});

describe('equalizer: response curve', () => {
  it('disabled EQ is transparent (0 dB everywhere)', () => {
    const { db } = computeEqualizerResponse([7, 6, 5, 4, 3, 2, 1, 0, -1, -2], false);
    for (const value of db) expect(Math.abs(value)).toBeLessThan(0.01);
  });

  it('enabled boost peaks near its band frequency', () => {
    const bands = new Array(10).fill(0);
    bands[2] = 6; // 125 Hz
    const { freqs, db } = computeEqualizerResponse(bands, true);
    const peakIndex = db.indexOf(Math.max(...db));
    expect(db[peakIndex]).toBeGreaterThan(3);
    expect(freqs[peakIndex]).toBeGreaterThan(70);
    expect(freqs[peakIndex]).toBeLessThan(220);
  });

  it('flat preset enabled stays near 0 dB', () => {
    const { db } = computeEqualizerResponse(new Array(10).fill(0), true);
    for (const value of db) expect(Math.abs(value)).toBeLessThan(0.01);
  });
});
