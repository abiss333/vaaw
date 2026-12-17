import { describe, expect, it } from 'vitest';
import { allowedInWave } from '../src/renderer/utils/waveExclusions';
import { playerBackground } from '../src/renderer/utils/playerBackground';
import { buildFallbackPalette } from '../src/renderer/utils/color';
import { buildFingerprintString } from '../src/shared/wave';
import { normalizeUiCustomization } from '../src/shared/customization';
import type { ScTrack } from '../src/shared/types';
const track = { id: 1, title: 'Example', user: { id: 4, username: 'Artist' }, duration: 120000 } as ScTrack;
describe('wave exclusions and large player background', () => {
  it('rejects a disliked ID', () => expect(allowedInWave(track, { ids: [1], fps: [] })).toBe(false));
  it('rejects a copy of the same recording by fingerprint', () => {
    expect(allowedInWave({ ...track, id: 2 }, { ids: [1], fps: [buildFingerprintString(track)] })).toBe(false);
  });
  it('allows unrelated tracks', () => expect(allowedInWave(track, { ids: [20], fps: [] })).toBe(true));
  it('rechecks the current block list rather than a request-time snapshot', () => {
    const blocked = { ids: [] as number[], fps: [] as string[] };
    expect(allowedInWave(track, blocked)).toBe(true); blocked.ids.push(1);
    expect(allowedInWave(track, blocked)).toBe(false);
  });
  it('uses valid color mixing for rgb palette values, without a clipped blurred bitmap', () => {
    const background = playerBackground(buildFallbackPalette('#ff5500'));
    expect(background).toContain('color-mix(in srgb, rgb(');
    expect(background).not.toMatch(/url\(|blur\(|rgb\([^)]*\)[0-9a-f]{2}/);
    expect(background).toContain('#0b0c11');
  });
  it('drops obsolete corner/glow/media-button settings when loading saved customizations', () => {
    const legacy = JSON.parse('{"cornerStyle":"pill","glowIntensity":"vivid","playerBtnBg":"tinted","playerBtnGlow":"vivid","playerBtnBorder":"accent"}');
    const result = normalizeUiCustomization(legacy);
    expect(result).not.toHaveProperty('cornerStyle'); expect(result).not.toHaveProperty('glowIntensity');
    expect(result).not.toHaveProperty('playerBtnBg');
    expect(result).not.toHaveProperty('playerBtnGlow');
    expect(result).not.toHaveProperty('playerBtnBorder');
  });
});
