import { describe, expect, it } from 'vitest';
import { assertTrustedSender, isTrustedSenderEvent, type TrustedSenderDeps } from '../src/main/ipcTrust';

const mainContents = { id: 'main-webcontents' };
const otherContents = { id: 'login-window-webcontents' };
const packagedDeps: TrustedSenderDeps = {
  getMainWindowWebContents: () => mainContents,
  appUrlOptions: () => ({ packaged: true, distDir: '/app/dist' }),
};
const devDeps: TrustedSenderDeps = {
  getMainWindowWebContents: () => mainContents,
  appUrlOptions: () => ({ packaged: false, devServerUrl: 'http://localhost:5173' }),
};

describe('isTrustedSenderEvent', () => {
  it('принимает главное окно с адресом приложения (сборка)', () => {
    expect(isTrustedSenderEvent({ sender: mainContents, senderFrame: { url: 'file:///app/dist/index.html' } }, packagedDeps)).toBe(true);
    expect(isTrustedSenderEvent({ sender: mainContents, senderFrame: { url: 'file:///app/dist/assets/app.js' } }, packagedDeps)).toBe(true);
  });

  it('принимает девсервер в dev', () => {
    expect(isTrustedSenderEvent({ sender: mainContents, senderFrame: { url: 'http://localhost:5173/' } }, devDeps)).toBe(true);
    expect(isTrustedSenderEvent({ sender: mainContents, senderFrame: { url: 'http://localhost:5173/src/renderer/main.tsx' } }, devDeps)).toBe(true);
  });

  it('чужой webContents отклоняется даже с адресом приложения', () => {
    expect(isTrustedSenderEvent({ sender: otherContents, senderFrame: { url: 'file:///app/dist/index.html' } }, packagedDeps)).toBe(false);
    expect(isTrustedSenderEvent({ sender: otherContents, senderFrame: { url: 'http://localhost:5173/' } }, devDeps)).toBe(false);
  });

  it('главное окно с чужим адресом отклоняется', () => {
    for (const url of [
      'https://evil.example/',
      'https://soundcloud.com/',
      'file:///etc/passwd',
      'file:///app/dist-evil/index.html',
      'http://localhost:5173/', // в packaged недопустим
      'http://127.0.0.1:5173/',
      'javascript:alert(1)',
    ]) {
      expect(isTrustedSenderEvent({ sender: mainContents, senderFrame: { url } }, packagedDeps), url).toBe(false);
    }
  });

  it('отсутствующая рама или окно — отказ', () => {
    expect(isTrustedSenderEvent({ sender: mainContents }, packagedDeps)).toBe(false);
    expect(isTrustedSenderEvent({ sender: mainContents, senderFrame: null }, packagedDeps)).toBe(false);
    expect(isTrustedSenderEvent({ sender: mainContents, senderFrame: { url: '' } }, packagedDeps)).toBe(false);
    expect(isTrustedSenderEvent({ sender: mainContents, senderFrame: { url: 'file:///app/dist/index.html' } }, { ...packagedDeps, getMainWindowWebContents: () => null })).toBe(false);
  });
});

describe('assertTrustedSender — понятная ошибка без утечки URL', () => {
  it('молча пропускает доверенное событие', () => {
    expect(() =>
      assertTrustedSender({ sender: mainContents, senderFrame: { url: 'file:///app/dist/index.html' } }, packagedDeps)
    ).not.toThrow();
  });

  it('бросает и не упоминает параметры/полный адрес', () => {
    let caught: Error | null = null;
    try {
      assertTrustedSender(
        { sender: mainContents, senderFrame: { url: 'https://evil.example/pwn?client_id=SECRETTOKEN&oauth_token=LEAKED' } },
        packagedDeps
      );
    } catch (error) {
      caught = error as Error;
    }
    expect(caught).not.toBeNull();
    expect(caught?.message).toContain('Недоверенный отправитель IPC');
    expect(caught?.message).toContain('evil.example');
    expect(caught?.message).not.toContain('SECRETTOKEN');
    expect(caught?.message).not.toContain('LEAKED');
    expect(caught?.message).not.toContain('client_id');
  });
});
