/**
 * ЗАДАЧА 4: OAuth-токен на диске только в зашифрованном виде.
 * При недоступном шифровании — токена в конфиге и в .bak быть не должно (живёт в cookie сессии).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const mocks = vi.hoisted(() => ({ tmp: '', encryptionAvailable: true }));
vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.tmp,
    on: vi.fn(),
  },
  safeStorage: {
    isEncryptionAvailable: () => mocks.encryptionAvailable,
    encryptString: (value: string) => Buffer.from('enc::' + value, 'utf8'),
    decryptString: (buf: Buffer) => {
      const raw = buf.toString('utf8');
      if (!raw.startsWith('enc::')) throw new Error('bad blob');
      return raw.slice('enc::'.length);
    },
  },
}));

import { AppStore, CONFIG_BACKUP_FILE_NAME } from '../src/main/store';

const FAKE_TOKEN = '9-876543-210123-zzYYxxWwVVuutt';

function makeTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-token-test-'));
}

function readMain(dir: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(dir, 'driftune-config.json'), 'utf8')) as Record<string, unknown>;
}

function readBak(dir: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(dir, CONFIG_BACKUP_FILE_NAME), 'utf8')) as Record<string, unknown>;
}

function writeRawConfig(dir: string, data: Record<string, unknown>, file = 'driftune-config.json'): void {
  fs.writeFileSync(path.join(dir, file), JSON.stringify(data, null, 2), 'utf8');
}

beforeEach(() => {
  mocks.tmp = makeTmpDir();
  mocks.encryptionAvailable = true;
});

afterEach(() => {
  fs.rmSync(mocks.tmp, { recursive: true, force: true });
});

describe('шифрование доступно', () => {
  it('setOAuthToken пишет только шифртекст, открытого токена в конфиге нет', () => {
    const store = new AppStore(mocks.tmp);
    store.setOAuthToken(FAKE_TOKEN);
    const raw = fs.readFileSync(path.join(mocks.tmp, 'driftune-config.json'), 'utf8');
    expect(raw).not.toContain(FAKE_TOKEN);
    const disk = readMain(mocks.tmp);
    expect(typeof disk.oauthTokenEncrypted).toBe('string');
    expect(disk.oauthTokenPlain).toBeUndefined();
    expect(store.getOAuthToken()).toBe(FAKE_TOKEN);
  });

  it('перезапуск: токен читается из конфига', () => {
    const first = new AppStore(mocks.tmp);
    first.setOAuthToken(FAKE_TOKEN);
    const second = new AppStore(mocks.tmp);
    expect(second.getOAuthToken()).toBe(FAKE_TOKEN);
  });
});

describe('шифрование НЕ доступно', () => {
  beforeEach(() => {
    mocks.encryptionAvailable = false;
  });

  it('токен НЕ записывается на диск; в памяти доступен; в .bak его нет', () => {
    const store = new AppStore(mocks.tmp);
    store.setOAuthToken(FAKE_TOKEN);
    const raw = fs.readFileSync(path.join(mocks.tmp, 'driftune-config.json'), 'utf8');
    expect(raw).not.toContain(FAKE_TOKEN);
    const disk = readMain(mocks.tmp);
    expect(disk.oauthTokenPlain).toBeUndefined();
    expect(disk.oauthTokenEncrypted).toBeUndefined();
    // В памяти токен доступен (на время работы)
    expect(store.getOAuthToken()).toBe(FAKE_TOKEN);
    // .bak тоже чист
    const bakPath = path.join(mocks.tmp, CONFIG_BACKUP_FILE_NAME);
    if (fs.existsSync(bakPath)) {
      expect(fs.readFileSync(bakPath, 'utf8')).not.toContain(FAKE_TOKEN);
    }
  });

  it('после перезапуска токена нет (cookie сессии — источник правды), вход не падает', () => {
    const first = new AppStore(mocks.tmp);
    first.setOAuthToken(FAKE_TOKEN);
    const second = new AppStore(mocks.tmp);
    expect(second.getOAuthToken()).toBeNull();
  });

  it('очистка токена (logout) удаляет и память, и остатки на диске', () => {
    const store = new AppStore(mocks.tmp);
    store.setOAuthToken(FAKE_TOKEN);
    store.setOAuthToken(null);
    const raw = fs.readFileSync(path.join(mocks.tmp, 'driftune-config.json'), 'utf8');
    expect(raw).not.toContain(FAKE_TOKEN);
    expect(store.getOAuthToken()).toBeNull();
  });
});

describe('миграция старого конфига при запуске', () => {
  it('oauthTokenPlain + шифрование доступно → перешифрован и перезаписан, открытого поля нет', () => {
    // settings вообще отсутствует — load() подставит дефолты
    writeRawConfig(mocks.tmp, { oauthTokenPlain: FAKE_TOKEN });
    const store = new AppStore(mocks.tmp);
    expect(store.getOAuthToken()).toBe(FAKE_TOKEN);
    const raw = fs.readFileSync(path.join(mocks.tmp, 'driftune-config.json'), 'utf8');
    expect(raw).not.toContain(FAKE_TOKEN);
    const disk = readMain(mocks.tmp);
    expect(typeof disk.oauthTokenEncrypted).toBe('string');
    expect(disk.oauthTokenPlain).toBeUndefined();
  });

  it('oauthTokenPlain + шифрование недоступно → открытое поле удалено, токена на диске нет', () => {
    mocks.encryptionAvailable = false;
    writeRawConfig(mocks.tmp, { oauthTokenPlain: FAKE_TOKEN });
    const store = new AppStore(mocks.tmp);
    expect(store.getOAuthToken()).toBeNull();
    const raw = fs.readFileSync(path.join(mocks.tmp, 'driftune-config.json'), 'utf8');
    expect(raw).not.toContain(FAKE_TOKEN);
    expect(readMain(mocks.tmp).oauthTokenPlain).toBeUndefined();
  });

  it('открытый токен в .bak вычищается миграцией даже если основной конфиг чист', () => {
    // Основной конфиг «чистый», как будто токен уже мигрировал, а .bak остался старым.
    writeRawConfig(mocks.tmp, { settings: undefined, clientId: 'cid' });
    writeRawConfig(mocks.tmp, { oauthTokenPlain: FAKE_TOKEN, settings: undefined }, CONFIG_BACKUP_FILE_NAME);
    new AppStore(mocks.tmp);
    const bakRaw = fs.readFileSync(path.join(mocks.tmp, CONFIG_BACKUP_FILE_NAME), 'utf8');
    expect(bakRaw).not.toContain(FAKE_TOKEN);
    expect(readBak(mocks.tmp).oauthTokenPlain).toBeUndefined();
    // При доступном шифровании .bak получил шифртекст вместо открытого токена
    expect(typeof readBak(mocks.tmp).oauthTokenEncrypted).toBe('string');
  });

  it('открытый токен в .bak вычищается миграцией при недоступном шифровании (без шифртекста)', () => {
    mocks.encryptionAvailable = false;
    writeRawConfig(mocks.tmp, { settings: undefined, clientId: 'cid' });
    writeRawConfig(mocks.tmp, { oauthTokenPlain: FAKE_TOKEN, settings: undefined }, CONFIG_BACKUP_FILE_NAME);
    new AppStore(mocks.tmp);
    const bak = readBak(mocks.tmp);
    expect(bak.oauthTokenPlain).toBeUndefined();
    expect(bak.oauthTokenEncrypted).toBeUndefined();
    expect(fs.readFileSync(path.join(mocks.tmp, CONFIG_BACKUP_FILE_NAME), 'utf8')).not.toContain(FAKE_TOKEN);
  });

  it('миграция при запуске не копирует открытый токен в .bak', () => {
    writeRawConfig(mocks.tmp, { oauthTokenPlain: FAKE_TOKEN });
    new AppStore(mocks.tmp);
    const bakPath = path.join(mocks.tmp, CONFIG_BACKUP_FILE_NAME);
    if (fs.existsSync(bakPath)) {
      expect(fs.readFileSync(bakPath, 'utf8')).not.toContain(FAKE_TOKEN);
    }
  });
});
