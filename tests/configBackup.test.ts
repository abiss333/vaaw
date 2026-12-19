/**
 * Атомарная запись конфига и .bak-страховка: конфиг пишется через tmp+rename,
 * предыдущее состояние копия до записи, при битости основного файла загрузка
 * восстанавливается из .bak.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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

const mocks = vi.hoisted(() => ({ tmp: '' }));

import { AppStore, CONFIG_BACKUP_FILE_NAME } from '../src/main/store';

function makeTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-store-test-'));
}

describe('config.json: атомарность и .bak', () => {
  beforeEach(() => {
    mocks.tmp = makeTmpDir();
  });

  afterEach(() => {
    fs.rmSync(mocks.tmp, { recursive: true, force: true });
  });

  it('создаёт .bak с предыдущим состоянием и не оставляет tmp-файлов', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    store.saveSettings({ ...settings, volume: 0.5 });
    const firstConfig = fs.readFileSync(path.join(mocks.tmp, 'driftune-config.json'), 'utf8');

    store.saveSettings({ ...settings, volume: 0.6 });

    const backup = fs.readFileSync(path.join(mocks.tmp, CONFIG_BACKUP_FILE_NAME), 'utf8');
    expect(backup).toBe(firstConfig);
    expect(backup).toContain('"volume": 0.5');
    expect(fs.readdirSync(mocks.tmp).filter((f) => f.includes('.tmp-'))).toHaveLength(0);
  });

  it('при битости основного конфига восстанавливается из .bak', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    store.saveSettings({ ...settings, volume: 0.42 });
    store.saveSettings({ ...settings, volume: 0.43 }); // теперь .bak держит 0.42

    // Портим основной конфиг (как после сбоя посередине записи).
    fs.writeFileSync(path.join(mocks.tmp, 'driftune-config.json'), '{"settings": corruption', 'utf8');

    const recovered = new AppStore(mocks.tmp);
    expect(recovered.getSettings().volume).toBe(0.42);
  });

  it('.bak переживает «вечное» состояние без основного файла вообще', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    store.saveSettings({ ...settings, volume: 0.77 });
    store.saveSettings({ ...settings, volume: 0.78 }); // .bak = 0.77
    fs.rmSync(path.join(mocks.tmp, 'driftune-config.json'), { force: true });

    const recovered = new AppStore(mocks.tmp);
    expect(recovered.getSettings().volume).toBe(0.77);
  });
});
