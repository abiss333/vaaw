import { describe, expect, it } from 'vitest';
import {
  isAppOwnUrl,
  isGitHubReleaseUrl,
  isPermissionAllowed,
  isPermissionAllowedWithDetails,
  isSafeExternalUrl,
  ALLOWED_PERMISSION_NAMES,
} from '../src/shared/externalUrl';

describe('isSafeExternalUrl — внешнее открытие', () => {
  it('https разрешён', () => {
    expect(isSafeExternalUrl('https://github.com/abiss333/vaaw/releases')).toBe(true);
    expect(isSafeExternalUrl('https://soundcloud.com/artist/track')).toBe(true);
  });

  it('http запрещён', () => {
    expect(isSafeExternalUrl('http://github.com/')).toBe(false);
    expect(isSafeExternalUrl('http://soundcloud.com/')).toBe(false);
    expect(isSafeExternalUrl('http://127.0.0.1:8080/')).toBe(false);
  });

  it('прочие схемы запрещены', () => {
    for (const url of ['ftp://x/', 'file:///c:/temp/x', 'javascript:alert(1)', 'data:text/html,x', 'mailto:a@b.c', 'slack://open']) {
      expect(isSafeExternalUrl(url), url).toBe(false);
    }
  });

  it('userinfo и управляющие символы запрещены', () => {
    expect(isSafeExternalUrl('https://user:pass@example.com/')).toBe(false);
    expect(isSafeExternalUrl('https://user@example.com/')).toBe(false);
    expect(isSafeExternalUrl('https://example.com/\u0000')).toBe(false);
    expect(isSafeExternalUrl('https://example.com/\r\nHeader: x')).toBe(false);
    expect(isSafeExternalUrl('https://example.com/\u007f')).toBe(false);
    expect(isSafeExternalUrl('https://ex ample.com/')).toBe(false);
  });

  it('мусор и пустота не падают', () => {
    expect(isSafeExternalUrl('')).toBe(false);
    expect(isSafeExternalUrl('not a url')).toBe(false);
    // @ts-expect-error защита от нестрогого вызова
    expect(isSafeExternalUrl(undefined)).toBe(false);
  });
});

describe('isGitHubReleaseUrl — только github.com/abiss333/vaaw', () => {
  it('страницы и релизы репозитория разрешены', () => {
    expect(isGitHubReleaseUrl('https://github.com/abiss333/vaaw')).toBe(true);
    expect(isGitHubReleaseUrl('https://github.com/abiss333/vaaw/releases')).toBe(true);
    expect(isGitHubReleaseUrl('https://github.com/abiss333/vaaw/releases/tag/v0.24.0')).toBe(true);
    expect(isGitHubReleaseUrl('https://github.com/abiss333/vaaw/releases/download/v0.24.0/Driftune-Setup-0.24.0-x64.exe')).toBe(true);
    expect(isGitHubReleaseUrl('https://github.com/abiss333/vaaw/releases/expanded_assets/v0.24.0')).toBe(true);
  });

  it('другие владельцы, репозитории, хосты и схемы запрещены', () => {
    expect(isGitHubReleaseUrl('https://github.com/other/vaaw/releases')).toBe(false);
    expect(isGitHubReleaseUrl('https://github.com/abiss333/other/releases')).toBe(false);
    expect(isGitHubReleaseUrl('https://gist.github.com/abiss333/vaaw')).toBe(false);
    expect(isGitHubReleaseUrl('https://raw.githubusercontent.com/abiss333/vaaw/main/README.md')).toBe(false);
    expect(isGitHubReleaseUrl('https://github.com.evil.example/abiss333/vaaw')).toBe(false);
    expect(isGitHubReleaseUrl('https://user:token@github.com/abiss333/vaaw')).toBe(false);
    expect(isGitHubReleaseUrl('http://github.com/abiss333/vaaw')).toBe(false);
    expect(isGitHubReleaseUrl('https://evil.example/abiss333/vaaw')).toBe(false);
  });
});

describe('isAppOwnUrl — собственные адреса приложения', () => {
  const packaged = { packaged: true, distDir: '/app/dist' };
  it('сборка: file:// внутри dist разрешён', () => {
    expect(isAppOwnUrl('file:///app/dist/index.html', packaged)).toBe(true);
    expect(isAppOwnUrl('file:///app/dist/assets/index-abc123.js', packaged)).toBe(true);
  });
  it('сборка: file:// вне dist и http запрещены', () => {
    expect(isAppOwnUrl('file:///app/dist-evil/index.html', packaged)).toBe(false);
    expect(isAppOwnUrl('file:///etc/passwd', packaged)).toBe(false);
    expect(isAppOwnUrl('http://localhost:5173/', packaged)).toBe(false);
    expect(isAppOwnUrl('https://app/dist/index.html', packaged)).toBe(false);
  });
  it('dev: origin девсервера разрешён, соседи нет', () => {
    const dev = { packaged: false, devServerUrl: 'http://localhost:5173' };
    expect(isAppOwnUrl('http://localhost:5173/', dev)).toBe(true);
    expect(isAppOwnUrl('http://localhost:5173/src/renderer/main.tsx', dev)).toBe(true);
    expect(isAppOwnUrl('http://127.0.0.1:5173/', dev)).toBe(false);
    expect(isAppOwnUrl('http://localhost:4173/', dev)).toBe(false);
    expect(isAppOwnUrl('https://localhost:5173/', dev)).toBe(false);
    expect(isAppOwnUrl('file:///app/dist/index.html', dev)).toBe(false);
  });
});

describe('isPermissionAllowed — только буферные разрешения', () => {
  it('clipboard-read и clipboard-sanitized-write разрешены', () => {
    expect(isPermissionAllowed('clipboard-read')).toBe(true);
    expect(isPermissionAllowed('clipboard-sanitized-write')).toBe(true);
  });
  it('всё остальное запрещено', () => {
    for (const perm of ['media', 'notifications', 'geolocation', 'fullscreen', 'pointerLock', 'openExternal', 'storage-access', 'midi', 'serial', 'usb', 'hid', 'display-capture', 'speaker-selection', 'window-management', 'keyboardLock', 'unknown', 'fileSystem', 'deprecated-sync-clipboard-read']) {
      expect(isPermissionAllowed(perm), perm).toBe(false);
    }
  });
  it('список разрешений стабилен', () => {
    expect([...ALLOWED_PERMISSION_NAMES].sort()).toEqual(['clipboard-read', 'clipboard-sanitized-write']);
  });
});

describe('isPermissionAllowedWithDetails — аудио только для названий устройств', () => {
  it('clipboard-* по-прежнему разрешены', () => {
    expect(isPermissionAllowedWithDetails('clipboard-read')).toBe(true);
    expect(isPermissionAllowedWithDetails('clipboard-sanitized-write')).toBe(true);
  });
  it('media с audio-типом разрешён (нужен для показа названий устройств)', () => {
    expect(isPermissionAllowedWithDetails('media', ['audio'])).toBe(true);
    expect(isPermissionAllowedWithDetails('media', [])).toBe(true);
    expect(isPermissionAllowedWithDetails('media')).toBe(true);
    expect(isPermissionAllowedWithDetails('media', null)).toBe(true);
  });
  it('media с видео — отказ (камеру приложению не выдаём)', () => {
    expect(isPermissionAllowedWithDetails('media', ['video'])).toBe(false);
    expect(isPermissionAllowedWithDetails('media', ['audio', 'video'])).toBe(false);
  });
  it('все остальные разрешения по-прежнему отклоняются', () => {
    for (const perm of ['notifications', 'geolocation', 'display-capture', 'speaker-selection', 'unknown']) {
      expect(isPermissionAllowedWithDetails(perm, ['audio']), perm).toBe(false);
    }
  });
});
