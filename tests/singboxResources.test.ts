/**
 * sing-box из встроенных ресурсов: в упакованной сборке PATH и cwd игнорируются,
 * бинарник ищется только в resourcesPath/bin; в dev — допустимы локальные пути и PATH.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const mocks = vi.hoisted(() => ({ tmp: '', packaged: false }));

vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.tmp,
    getAppPath: () => path.join(mocks.tmp, 'app'),
    get isPackaged() {
      return mocks.packaged;
    },
    on: vi.fn(),
  },
}));

import { findSingBoxBinary } from '../src/main/network/singboxManager';

const isWindows = process.platform === 'win32';
const BIN_NAME = isWindows ? 'sing-box.exe' : 'sing-box';
const SCRIPT = isWindows ? '@echo off\r\necho sing-box version 1.2.3\r\n' : '#!/bin/sh\necho "sing-box version 1.2.3"\n';

function fakeSingBoxAt(binDir: string): string {
  fs.mkdirSync(binDir, { recursive: true });
  const bin = path.join(binDir, BIN_NAME);
  fs.writeFileSync(bin, SCRIPT, { mode: 0o755 });
  return bin;
}

describe('findSingBoxBinary — упаковка против dev', () => {
  const savedResourcesPath = (process as { resourcesPath?: string }).resourcesPath;
  const savedPath = process.env.PATH;

  beforeEach(() => {
    mocks.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-singbox-test-'));
    mocks.packaged = false;
    (process as { resourcesPath?: string }).resourcesPath = undefined;
    process.env.PATH = savedPath;
  });

  afterEach(() => {
    (process as { resourcesPath?: string }).resourcesPath = savedResourcesPath;
    process.env.PATH = savedPath;
    fs.rmSync(mocks.tmp, { recursive: true, force: true });
  });

  it('упаковка: бинарник в resourcesPath/bin найден', () => {
    mocks.packaged = true;
    (process as { resourcesPath?: string }).resourcesPath = mocks.tmp;
    const bin = fakeSingBoxAt(path.join(mocks.tmp, 'bin'));

    const found = findSingBoxBinary();
    expect(found.found).toBe(true);
    // На Windows пути могут отличаться формой (8.3/полная) — сравниваем через realpath
    expect(fs.realpathSync.native(found.path as string)).toBe(fs.realpathSync.native(bin));
    if (!isWindows) {
      // На Windows «бинарник» — текстовый файл, exec не пройдёт; на POSIX shebang-скрипт выполняется
      expect(found.version).toBe('1.2.3');
    }
  });

  it('упаковка: sing-box из PATH НЕ подхватывается (только встроенный)', () => {
    mocks.packaged = true;
    (process as { resourcesPath?: string }).resourcesPath = path.join(mocks.tmp, 'resources-empty');

    // PATH указывает на каталог со «своим» sing-box — в упаковке он игнорируется
    const pathDir = path.join(mocks.tmp, 'path-dir');
    fakeSingBoxAt(pathDir);
    process.env.PATH = `${pathDir}${path.delimiter}${savedPath ?? ''}`;

    const found = findSingBoxBinary();
    expect(found.found).toBe(false);
  });

  it('упаковка: dev-пути (appPath/resources/bin) тоже не используются', () => {
    mocks.packaged = true;
    (process as { resourcesPath?: string }).resourcesPath = path.join(mocks.tmp, 'resources-empty');
    fakeSingBoxAt(path.join(mocks.tmp, 'app', 'resources', 'bin')); // getAppPath()/resources/bin — только для dev

    const found = findSingBoxBinary();
    expect(found.found).toBe(false);
  });

  it('dev: бинарник из PATH подхватывается', () => {
    mocks.packaged = false;
    const pathDir = path.join(mocks.tmp, 'path-dir');
    fakeSingBoxAt(pathDir);
    process.env.PATH = `${pathDir}${path.delimiter}${savedPath ?? ''}`;

    const found = findSingBoxBinary();
    expect(found.found).toBe(true);
    // where/which могут вернуть путь в иной форме — сравниваем нормализованно
    expect(fs.realpathSync.native(found.path as string)).toBe(
      fs.realpathSync.native(path.join(pathDir, BIN_NAME)),
    );
  });
});
