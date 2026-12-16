import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  normalizeCrossfadeSec,
  shouldTriggerCrossfade,
  computeFadeSec,
  CROSSFADE_OPTIONS,
  CROSSFADE_MIN_SEC,
  CROSSFADE_MAX_SEC,
} from '../src/shared/crossfade';
import { AudioEngine } from '../src/renderer/services/audioEngine';
import type { ScTrack, StreamResolveResult } from '../src/shared/types';

describe('normalizeCrossfadeSec', () => {
  it('treats 0, negatives, NaN and non-numbers as выключено', () => {
    expect(normalizeCrossfadeSec(0)).toBe(0);
    expect(normalizeCrossfadeSec(-3)).toBe(0);
    expect(normalizeCrossfadeSec(Number.NaN)).toBe(0);
    expect(normalizeCrossfadeSec(undefined)).toBe(0);
    expect(normalizeCrossfadeSec(null)).toBe(0);
    expect(normalizeCrossfadeSec('8')).toBe(0);
  });

  it('clamps positive values into the 5..12 range', () => {
    expect(normalizeCrossfadeSec(1)).toBe(CROSSFADE_MIN_SEC);
    expect(normalizeCrossfadeSec(4.9)).toBe(CROSSFADE_MIN_SEC);
    expect(normalizeCrossfadeSec(5)).toBe(5);
    expect(normalizeCrossfadeSec(8)).toBe(8);
    expect(normalizeCrossfadeSec(8.6)).toBe(9);
    expect(normalizeCrossfadeSec(12)).toBe(12);
    expect(normalizeCrossfadeSec(99)).toBe(CROSSFADE_MAX_SEC);
  });

  it('exposes exactly the off switch plus 5..12 options', () => {
    expect(CROSSFADE_OPTIONS).toEqual([0, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
});

describe('shouldTriggerCrossfade', () => {
  it('fires only inside the last crossfadeSec seconds', () => {
    expect(shouldTriggerCrossfade(100_000, 200_000, 8)).toBe(false);
    expect(shouldTriggerCrossfade(191_999, 200_000, 8)).toBe(false);
    expect(shouldTriggerCrossfade(192_000, 200_000, 8)).toBe(true);
    expect(shouldTriggerCrossfade(193_000, 200_000, 8)).toBe(true);
    expect(shouldTriggerCrossfade(200_000, 200_000, 8)).toBe(false);
    expect(shouldTriggerCrossfade(210_000, 200_000, 8)).toBe(false);
  });

  it('never crossfades very short tracks (fade would eat the track)', () => {
    expect(shouldTriggerCrossfade(10_000, 15_000, 8)).toBe(false);
    expect(shouldTriggerCrossfade(8_500, 16_000, 8)).toBe(true);
  });

  it('is off when crossfade is disabled or duration is not finite', () => {
    expect(shouldTriggerCrossfade(193_000, 200_000, 0)).toBe(false);
    expect(shouldTriggerCrossfade(0, Number.POSITIVE_INFINITY, 8)).toBe(false);
    expect(shouldTriggerCrossfade(0, Number.NaN, 8)).toBe(false);
    expect(shouldTriggerCrossfade(Number.NaN, 200_000, 8)).toBe(false);
  });
});

describe('computeFadeSec', () => {
  it('uses the configured length when enough time remains', () => {
    expect(computeFadeSec(10_000, 8)).toBe(8);
  });

  it('compresses when the stream resolved late', () => {
    expect(computeFadeSec(3_000, 8)).toBe(3);
  });

  it('never drops below 1 second and never exceeds crossfadeSec', () => {
    expect(computeFadeSec(100, 8)).toBe(1);
    expect(computeFadeSec(0, 8)).toBe(8); // трек уже кончился — fade идёт на полную
    expect(computeFadeSec(60_000, 8)).toBe(8);
    expect(computeFadeSec(5_000, 0)).toBe(0);
  });
});

describe('AudioEngine.crossfadeTo fallback', () => {
  const track = { id: 1, title: 'Test' } as ScTrack;
  const progressive = { url: 'https://example.invalid/audio', protocol: 'progressive' } as StreamResolveResult;
  const demoStream = { url: 'demo://track/1', protocol: 'progressive' } as unknown as StreamResolveResult;

  beforeEach(() => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', {});
    vi.stubGlobal(
      'Audio',
      class {
        src = '';
        pause = vi.fn();
        play = vi.fn(async () => undefined);
        removeAttribute = vi.fn();
        load = vi.fn();
        addEventListener = vi.fn();
      }
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('returns false (caller falls back to loadAndPlay) when Web Audio is unavailable', async () => {
    const engine = new AudioEngine({
      onError: vi.fn(),
      onEnded: vi.fn(),
      onPlayStateChange: vi.fn(),
      onTimeUpdate: vi.fn(),
    });
    engine.setCrossfadeSeconds(8);
    await expect(engine.crossfadeTo(track, progressive)).resolves.toBe(false);
  });

  it('returns false for demo streams even with crossfade enabled', async () => {
    const engine = new AudioEngine({
      onError: vi.fn(),
      onEnded: vi.fn(),
      onPlayStateChange: vi.fn(),
      onTimeUpdate: vi.fn(),
    });
    engine.setCrossfadeSeconds(10);
    await expect(engine.crossfadeTo(track, demoStream)).resolves.toBe(false);
  });
});
