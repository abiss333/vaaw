// @vitest-environment jsdom
/**
 * Эквалайзер в веб-демо мосте: настройки не должны теряться при записи и чтении
 * (раньше мост вычищал ключ как «legacy» — карточка EQ сбрасывалась после сохранения).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createBrowserDemoBridge } from '../src/renderer/services/bridge';
import type { AppSettings } from '../src/shared/types';

const STORAGE_KEY = 'driftune_browser_settings_v1';

const eqSettings = {
  enabled: true,
  presetId: 'custom',
  bands: [6, 3, 0, 0, 0, 0, 0, 0, 0, -2],
};

describe('demo bridge: equalizer round-trip', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saveSettings keeps equalizer and getSettings returns it', async () => {
    const bridge = createBrowserDemoBridge();
    const base = await bridge.getSettings();
    const saved = await bridge.saveSettings({ ...base, equalizer: eqSettings } as AppSettings);
    expect(saved.equalizer).toEqual(eqSettings);
    const reread = await bridge.getSettings();
    expect(reread.equalizer).toEqual(eqSettings);
  });

  it('loads equalizer from storage on creation', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ onboardingCompleted: true, equalizer: eqSettings }));
    const bridge = createBrowserDemoBridge();
    const loaded = await bridge.getSettings();
    expect(loaded.equalizer).toEqual(eqSettings);
  });

  it('clamps out-of-range bands on save', async () => {
    const bridge = createBrowserDemoBridge();
    const base = await bridge.getSettings();
    const saved = await bridge.saveSettings({
      ...base,
      equalizer: { enabled: true, presetId: 'custom', bands: [99, -99] },
    } as AppSettings);
    expect(saved.equalizer?.bands[0]).toBe(12);
    expect(saved.equalizer?.bands[1]).toBe(-12);
    expect(saved.equalizer?.bands).toHaveLength(10);
  });
});
