import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHROME_BRIDGE_DIR_NAME,
  CHROME_BRIDGE_REG_KEY,
  CHROME_CLEANUP_MARKER,
  cleanupLegacyChromeBridge,
} from '../src/main/chromeCleanup';

describe('cleanupLegacyChromeBridge', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-cleanup-'));
    const bridgeDir = path.join(dir, CHROME_BRIDGE_DIR_NAME);
    fs.mkdirSync(bridgeDir);
    fs.writeFileSync(path.join(bridgeDir, 'bridge.key'), 'x'.repeat(64));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('deletes the registry key and the ChromeBridge folder once, then writes a marker', async () => {
    const exec = vi.fn(async () => undefined);
    const ran = await cleanupLegacyChromeBridge({ userDataDir: dir, platform: 'win32', exec });
    expect(ran).toBe(true);
    expect(exec).toHaveBeenCalledWith('reg', ['delete', CHROME_BRIDGE_REG_KEY, '/f']);
    expect(fs.existsSync(path.join(dir, CHROME_BRIDGE_DIR_NAME))).toBe(false);
    expect(fs.existsSync(path.join(dir, CHROME_CLEANUP_MARKER))).toBe(true);

    exec.mockClear();
    const again = await cleanupLegacyChromeBridge({ userDataDir: dir, platform: 'win32', exec });
    expect(again).toBe(false);
    expect(exec).not.toHaveBeenCalled();
  });

  it('never throws when reg fails, and still removes the folder', async () => {
    const exec = vi.fn(async () => {
      throw new Error('access denied');
    });
    const ran = await cleanupLegacyChromeBridge({ userDataDir: dir, platform: 'win32', exec });
    expect(ran).toBe(true);
    expect(fs.existsSync(path.join(dir, CHROME_BRIDGE_DIR_NAME))).toBe(false);
    expect(fs.existsSync(path.join(dir, CHROME_CLEANUP_MARKER))).toBe(true);
  });

  it('does not call reg outside Windows but still cleans the folder', async () => {
    const exec = vi.fn(async () => undefined);
    const ran = await cleanupLegacyChromeBridge({ userDataDir: dir, platform: 'linux', exec });
    expect(ran).toBe(true);
    expect(exec).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(dir, CHROME_BRIDGE_DIR_NAME))).toBe(false);
  });

  it('does not touch the saved SoundCloud session storage', async () => {
    const sessionDir = path.join(dir, 'Partitions', 'soundcloud');
    fs.mkdirSync(sessionDir, { recursive: true });
    fs.writeFileSync(path.join(sessionDir, 'Cookies'), 'keep-me');
    await cleanupLegacyChromeBridge({ userDataDir: dir, platform: 'win32', exec: vi.fn(async () => undefined) });
    expect(fs.readFileSync(path.join(sessionDir, 'Cookies'), 'utf8')).toBe('keep-me');
  });
});
