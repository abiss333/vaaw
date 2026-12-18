import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const mocks = vi.hoisted(() => ({ tmp: '' }));
vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.tmp,
    on: vi.fn(),
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value: string) => Buffer.from(value, 'utf8'),
    decryptString: (buf: Buffer) => buf.toString('utf8'),
  },
}));

import { AppStore, UI_BACKUP_FILE_NAME } from '../src/main/store';
import { createDefaultUiCustomization } from '../src/shared/customization';
import type { AppSettings } from '../src/shared/types';

function makeTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-store-test-'));
}

describe('ui theme persisted across updates', () => {
  beforeEach(() => {
    mocks.tmp = makeTmpDir();
  });

  afterEach(() => {
    fs.rmSync(mocks.tmp, { recursive: true, force: true });
  });

  it('keeps the ui theme after the config file is recreated (update scenario)', () => {
    const first = new AppStore(mocks.tmp);
    const settings = first.getSettings();
    const customUi = { ...createDefaultUiCustomization(), accentColor: '#3b82f6', themeMode: 'midnight' as const, fontScale: 'large' as const };
    first.saveSettings({ ...settings, ui: customUi });

    // Конфиг «потерялся» при обновлении — остаётся только sidecar-бэкап темы.
    fs.rmSync(path.join(mocks.tmp, 'driftune-config.json'), { force: true });

    const second = new AppStore(mocks.tmp);
    const recovered = second.getSettings().ui;
    expect(recovered?.accentColor).toBe('#3b82f6');
    expect(recovered?.themeMode).toBe('midnight');
    expect(recovered?.fontScale).toBe('large');
  });

  it('keeps the previous ui when settings are saved without it', () => {
    const first = new AppStore(mocks.tmp);
    const settings = first.getSettings();
    first.saveSettings({ ...settings, ui: { ...createDefaultUiCustomization(), accentColor: '#10b981' } });

    const withoutUi = { ...first.getSettings() } as Partial<AppSettings>;
    delete withoutUi.ui;
    first.saveSettings(withoutUi as AppSettings);

    expect(first.getSettings().ui?.accentColor).toBe('#10b981');
  });

  it('writes and refreshes the sidecar backup on save', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    store.saveSettings({ ...settings, ui: { ...createDefaultUiCustomization(), accentColor: '#f59e0b' } });

    const backupPath = path.join(mocks.tmp, UI_BACKUP_FILE_NAME);
    expect(fs.existsSync(backupPath)).toBe(true);
    const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8')) as { ui?: { accentColor?: string } };
    expect(backup.ui?.accentColor).toBe('#f59e0b');
  });

  it('drops legacy media-button ui keys but keeps the theme valid', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    const withLegacy = {
      ...settings,
      ui: { ...createDefaultUiCustomization(), accentColor: '#8b5cf6', playerBtnBg: 'tinted', playerBtnGlow: 'vivid', playerBtnBorder: 'accent' },
    };
    const saved = store.saveSettings(withLegacy as unknown as AppSettings);
    expect(saved.ui?.accentColor).toBe('#8b5cf6');
    expect(saved.ui).not.toHaveProperty('playerBtnBg');
    expect(saved.ui).not.toHaveProperty('playerBtnGlow');
    expect(saved.ui).not.toHaveProperty('playerBtnBorder');
  });
});
