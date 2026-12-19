/**
 * openUpdatePage открывает только github.com/abiss333/vaaw:
 * подмена адреса в ответе GitHub (assetUrl/html_url) не уводит пользователя на чужой сайт.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  openExternal: vi.fn(async () => undefined),
}));

vi.mock('electron', () => ({
  app: { getVersion: () => '0.24.0', on: vi.fn() },
  shell: { openExternal: mocks.openExternal },
}));
vi.mock('node:https', () => ({
  default: { get: mocks.get },
  get: mocks.get,
}));
vi.mock('node:http', () => ({
  default: { Agent: class Agent {} },
  Agent: class Agent {},
}));

import { checkForUpdates, openUpdatePage } from '../src/main/updateCheck';

function respond(body: unknown) {
  mocks.get.mockImplementationOnce((_url: string, _opts: unknown, cb: (res: EventEmitter & { statusCode: number; headers: Record<string, string>; resume: () => void }) => void) => {
    const res = new EventEmitter() as EventEmitter & { statusCode: number; headers: Record<string, string>; resume: () => void; destroy: (e?: Error) => void };
    res.statusCode = 200;
    res.headers = {};
    res.resume = vi.fn();
    res.destroy = (err?: Error) => { if (err) res.emit('error', err); };
    cb(res);
    process.nextTick(() => {
      res.emit('data', Buffer.from(JSON.stringify(body)));
      res.emit('end');
    });
    return new EventEmitter();
  });
}

const releaseWith = (htmlUrl: string, assetUrl: string | null) => ({
  tag_name: 'v0.25.0',
  html_url: htmlUrl,
  assets: assetUrl
    ? [{ name: 'Driftune-Setup-0.25.0-x64.exe', browser_download_url: assetUrl, size: 100 }]
    : [],
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('openUpdatePage — только github.com/abiss333/vaaw', () => {
  it('открывает страницу релиза, если адрес легитимный', async () => {
    respond(releaseWith('https://github.com/abiss333/vaaw/releases/tag/v0.25.0', null));
    await checkForUpdates({ manual: true });
    await openUpdatePage();
    expect(mocks.openExternal).toHaveBeenCalledTimes(1);
    expect(mocks.openExternal).toHaveBeenCalledWith('https://github.com/abiss333/vaaw/releases/tag/v0.25.0');
  });

  it('открывает asset-ссылку только если она на github.com/abiss333/vaaw', async () => {
    respond(releaseWith(
      'https://github.com/abiss333/vaaw/releases/tag/v0.25.0',
      'https://github.com/abiss333/vaaw/releases/download/v0.25.0/Driftune-Setup-0.25.0-x64.exe'
    ));
    await checkForUpdates({ manual: true });
    await openUpdatePage();
    expect(mocks.openExternal).toHaveBeenCalledWith('https://github.com/abiss333/vaaw/releases/download/v0.25.0/Driftune-Setup-0.25.0-x64.exe');
  });

  it('подменённый asset-адрес НЕ открывается', async () => {
    respond(releaseWith(
      'https://github.com/abiss333/vaaw/releases/tag/v0.25.0',
      'https://evil.example/payload.exe'
    ));
    await checkForUpdates({ manual: true });
    await expect(openUpdatePage()).rejects.toThrow('Недопустимый адрес');
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });

  it('подменённый html_url (другой репозиторий) НЕ открывается', async () => {
    respond(releaseWith('https://github.com/other-owner/other-repo/releases/tag/v1', null));
    await checkForUpdates({ manual: true });
    await expect(openUpdatePage()).rejects.toThrow('Недопустимый адрес');
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });

  it('подменённый asset-адрес с userinfo НЕ открывается', async () => {
    respond(releaseWith(
      'https://github.com/abiss333/vaaw/releases/tag/v0.25.0',
      'https://github.com@evil.example/abiss333/vaaw/payload.exe'
    ));
    await checkForUpdates({ manual: true });
    await expect(openUpdatePage()).rejects.toThrow('Недопустимый адрес');
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });
});
