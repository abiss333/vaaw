import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Имитируем safeStorage с обратимым кодексом: 'enc::' + исходный текст.
// Значения в файле должны содержать префикс enc:v1: и НЕ содержать исходник.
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

import { AppStore, createDefaultSettings } from '../src/main/store';

function makeTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-store-test-'));
}

function readRawConfig(dir: string): string {
  return fs.readFileSync(path.join(dir, 'driftune-config.json'), 'utf8');
}

const SECRET_URI = 'vless://9b3f-secret-token@nl-edge.example.com:443?security=reality#node-1';
const SECRET_SUB = 'https://sub.provider.example/secret-subscription-token';

describe('proxy secrets at rest', () => {
  beforeEach(() => {
    mocks.tmp = makeTmpDir();
    mocks.encryptionAvailable = true;
  });

  afterEach(() => {
    fs.rmSync(mocks.tmp, { recursive: true, force: true });
  });

  it('encrypts uri/subscriptionUrl/proxyUrl on save, keeps plaintext in memory', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    store.saveSettings({
      ...settings,
      profiles: settings.profiles.map((p) =>
        p.id === 'singbox-vless'
          ? { ...p, uri: SECRET_URI, subscriptionUrl: SECRET_SUB, proxyUrl: 'http://user:pass@nl-edge.example.com:8080' }
          : p
      ),
    });

    // В памяти (и при getSettings) — расшифрованные значения
    const memory = store.getSettings();
    const live = memory.profiles.find((p) => p.id === 'singbox-vless');
    expect(live?.uri).toBe(SECRET_URI);

    // На диске — шифртекст, без секретов
    const raw = readRawConfig(mocks.tmp);
    expect(raw).not.toContain(SECRET_URI);
    expect(raw).not.toContain(SECRET_SUB);
    expect(raw).not.toContain('http://user:pass@nl-edge.example.com:8080');
    expect(raw).toContain('enc:v1:');
  });

  it('round-trips through save → reload', () => {
    const first = new AppStore(mocks.tmp);
    const settings = first.getSettings();
    first.saveSettings({
      ...settings,
      profiles: settings.profiles.map((p) => (p.id === 'singbox-vless' ? { ...p, uri: SECRET_URI } : p)),
    });

    const second = new AppStore(mocks.tmp);
    const reloaded = second.getSettings().profiles.find((p) => p.id === 'singbox-vless');
    expect(reloaded?.uri).toBe(SECRET_URI);
  });

  it('migrates a legacy plaintext config on next save', () => {
    // Симулируем старый конфиг: plaintext uri без префикса
    const legacy = createDefaultSettings();
    legacy.profiles = legacy.profiles.map((p) => (p.id === 'singbox-vless' ? { ...p, uri: SECRET_URI } : p));
    fs.writeFileSync(path.join(mocks.tmp, 'driftune-config.json'), JSON.stringify({ settings: legacy }, null, 2), 'utf8');

    const store = new AppStore(mocks.tmp);
    expect(store.getSettings().profiles.find((p) => p.id === 'singbox-vless')?.uri).toBe(SECRET_URI);

    // Любое последующее сохранение шифрует legacy-значение
    store.saveSettings({ ...store.getSettings() });
    expect(readRawConfig(mocks.tmp)).not.toContain(SECRET_URI);
  });

  it('survives a tampered encrypted field without crashing', () => {
    const store = new AppStore(mocks.tmp);
    store.saveSettings({
      ...store.getSettings(),
      profiles: store.getSettings().profiles.map((p) => (p.id === 'singbox-vless' ? { ...p, uri: SECRET_URI } : p)),
    });
    const onDisk = JSON.parse(readRawConfig(mocks.tmp)) as { settings: { profiles: Array<{ id: string; uri: string }> } };
    for (const p of onDisk.settings.profiles) {
      if (p.id === 'singbox-vless') p.uri = 'enc:v1:!!!not-base64!!!';
    }
    fs.writeFileSync(path.join(mocks.tmp, 'driftune-config.json'), JSON.stringify(onDisk), 'utf8');

    const reloaded = new AppStore(mocks.tmp);
    const profile = reloaded.getSettings().profiles.find((p) => p.id === 'singbox-vless');
    expect(profile?.uri).toBe('');
  });

  it('keeps values readable when safeStorage is unavailable (fallback)', () => {
    mocks.encryptionAvailable = false;
    const store = new AppStore(mocks.tmp);
    store.saveSettings({
      ...store.getSettings(),
      profiles: store.getSettings().profiles.map((p) => (p.id === 'singbox-vless' ? { ...p, uri: SECRET_URI } : p)),
    });
    expect(readRawConfig(mocks.tmp)).toContain(SECRET_URI);
    expect(store.getSettings().profiles.find((p) => p.id === 'singbox-vless')?.uri).toBe(SECRET_URI);
  });
});
