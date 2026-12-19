/**
 * safeOpenExternal / safeOpenReleasePage: внешнее открытие только https,
 * страница релиза — только github.com/abiss333/vaaw; shell.openExternal не вызывается для недопустимых адресов.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ openExternal: vi.fn(async () => undefined) }));

vi.mock('electron', () => ({
  shell: { openExternal: mocks.openExternal },
}));

import { safeOpenExternal, safeOpenReleasePage } from '../src/main/openExternal';

beforeEach(() => vi.clearAllMocks());

describe('safeOpenExternal', () => {
  it('https открывается', async () => {
    await safeOpenExternal('https://soundcloud.com/artist/track');
    expect(mocks.openExternal).toHaveBeenCalledWith('https://soundcloud.com/artist/track');
  });

  it('http, file, javascript, userinfo и управляющие символы не открываются', async () => {
    const bad = [
      'http://github.com/',
      'file:///c:/windows/system32/drivers/etc/hosts',
      'javascript:alert(1)',
      'data:text/html,<script>1</script>',
      'https://user:pass@example.com/',
      'https://user@example.com/',
      'https://example.com/\r\nX-Injected: 1',
      'ftp://example.com/',
      'not a url',
      '',
    ];
    for (const url of bad) {
      await expect(safeOpenExternal(url), url).rejects.toThrow();
    }
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });

  it('ошибка не содержит URL целиком и параметры', async () => {
    // Недопустимый адрес (пробел в хосте): бросаем ошибку, не открывая ничего
    const err = await safeOpenExternal('https://exa mple.com/x?client_id=SECRET&oauth_token=LEAK').catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).not.toContain('SECRET');
    expect((err as Error).message).not.toContain('LEAK');
    expect((err as Error).message).not.toContain('client_id');
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });
});

describe('safeOpenReleasePage', () => {
  it('github.com/abiss333/vaaw открывается', async () => {
    await safeOpenReleasePage('https://github.com/abiss333/vaaw/releases/tag/v0.24.1');
    expect(mocks.openExternal).toHaveBeenCalledWith('https://github.com/abiss333/vaaw/releases/tag/v0.24.1');
  });

  it('другие репозитории/владельцы/хосты не открываются', async () => {
    for (const url of [
      'https://github.com/other/repo/releases',
      'https://github.com/abiss333/other-repo',
      'https://gitlab.com/abiss333/vaaw',
      'https://github.com.evil.example/abiss333/vaaw',
      'http://github.com/abiss333/vaaw',
      'https://github.com/abiss333/vaaw/extra/../../../evil',
    ]) {
      await expect(safeOpenReleasePage(url), url).rejects.toThrow();
    }
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });

  it('asset-ссылка на другой хост (даже при нужном пути) не открывается', async () => {
    await expect(safeOpenReleasePage('https://objects.githubusercontent.com/asset-123')).rejects.toThrow();
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });
});
