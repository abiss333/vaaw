/**
 * Встроенная поверхность проверки DataDome (verifySurface):
 * - чистая геометрия computeVerifySurfaceBounds (rect от renderer уже под CSS zoom,
 *   поэтому делится на uiScale; кламп по окну, мини-плеер, битые значения);
 * - переходы предъявления: загрузка → ожидание → пройдено / IP ограничен / отмена,
 *   после отмены cancelActiveCaptcha моста очищается;
 * - исходный инвариант: мост и поверхность не показывают посторонних окон
 *   (loginWindow сюда пока не входит — это блок 3).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => {
  interface FrameResult {
    blocked: boolean;
    ip?: string;
  }
  class FakeWebContents {
    handlers = new Map<string, Array<(...args: never[]) => void>>();
    loadedUrls: string[] = [];
    focused = false;
    closed = false;
    passCalls = 0;
    passAfter = 2;
    framePresent = true;
    initialClear = true;
    frameResult: FrameResult = { blocked: false };
    mainFrame = {
      framesInSubtree: [] as Array<{ executeJavaScript: (script: string) => Promise<unknown> }>,
    };
    on(event: string, cb: (...args: never[]) => void): void {
      const list = this.handlers.get(event) ?? [];
      list.push(cb);
      this.handlers.set(event, list);
    }
    setUserAgent(): void {}
    setAudioMuted(): void {}
    setWindowOpenHandler(): void {}
    async loadURL(url: string): Promise<void> {
      this.loadedUrls.push(url);
    }
    async executeJavaScript(script: string): Promise<unknown> {
      if (script.includes("window.__wcDdState === 'passed'")) {
        this.passCalls += 1;
        return this.passCalls >= this.passAfter;
      }
      if (script.includes("querySelector('iframe[src*=")) {
        return this.framePresent;
      }
      if (script.includes("innerHTML.includes('captcha-delivery.com')") && script.includes('!document.body')) {
        return this.initialClear;
      }
      return undefined;
    }
    focus(): void {
      this.focused = true;
    }
    close(): void {
      this.closed = true;
    }
  }
  class FakeWebContentsView {
    static instances: FakeWebContentsView[] = [];
    webContents = new FakeWebContents();
    bounds: unknown = null;
    visible = true;
    constructor() {
      this.webContents.mainFrame.framesInSubtree = [
        { executeJavaScript: async () => this.webContents.frameResult },
      ];
      FakeWebContentsView.instances.push(this);
    }
    setBounds(bounds: unknown): void {
      this.bounds = bounds;
    }
    setVisible(visible: boolean): void {
      this.visible = visible;
    }
  }
  class FakeBrowserWindow {}
  const ses = { setUserAgent: () => undefined };
  return { FakeWebContentsView, FakeBrowserWindow, ses };
});

vi.mock('electron', () => ({
  WebContentsView: hoisted.FakeWebContentsView,
  BrowserWindow: hoisted.FakeBrowserWindow,
  session: {
    fromPartition: () => hoisted.ses,
    defaultSession: {},
  },
}));

import {
  computeVerifySurfaceBounds,
  VerifySurfaceCancelledError,
  VerifySurfaceIpBlockedError,
  VerifySurfaceManager,
  VerifySurfaceMiniUnavailableError,
  type VerifyPhase,
} from '../src/main/soundcloud/verifySurface';
import { DataDomeCancelledError, SoundCloudWebBridge } from '../src/main/soundcloud/webBridge';

function fakeWindow() {
  return {
    isDestroyed: () => false,
    getContentSize: () => [1280, 800] as [number, number],
    contentView: { addChildView: () => undefined, removeChildView: () => undefined },
    on: () => undefined,
    removeListener: () => undefined,
  } as never;
}

function makeManager(opts?: { mini?: boolean }) {
  const phases: VerifyPhase[] = [];
  const manager = new VerifySurfaceManager(() => fakeWindow(), {
    isMiniMode: () => opts?.mini ?? false,
    onPhase: (phase) => phases.push(phase),
  });
  return { manager, phases };
}

beforeEach(() => {
  hoisted.FakeWebContentsView.instances.length = 0;
});

describe('computeVerifySurfaceBounds', () => {
  const content = { width: 1280, height: 800 };

  it('uiScale 1: rect как есть', () => {
    expect(computeVerifySurfaceBounds(content, { x: 390, y: 190, width: 500, height: 420 }, 1, false)).toEqual({
      x: 390,
      y: 190,
      width: 500,
      height: 420,
    });
  });

  it.each([0.8, 0.92, 1.1, 1.25, 1.5])('uiScale %s: отмасштабированный rect делится обратно', (scale) => {
    const layout = { x: 390, y: 190, width: 500, height: 420 };
    const scaled = {
      x: layout.x * scale,
      y: layout.y * scale,
      width: layout.width * scale,
      height: layout.height * scale,
    };
    expect(computeVerifySurfaceBounds(content, scaled, scale, false)).toEqual(layout);
  });

  it('дробный uiScale округляет к ближайшему DIP', () => {
    expect(computeVerifySurfaceBounds(content, { x: 151, y: 76, width: 301, height: 201 }, 1.5, false)).toEqual({
      x: 101,
      y: 51,
      width: 201,
      height: 134,
    });
  });

  it('клампит правый/нижний край по содержимому окна', () => {
    expect(computeVerifySurfaceBounds(content, { x: 1100, y: 700, width: 500, height: 300 }, 1, false)).toEqual({
      x: 1100,
      y: 700,
      width: 180,
      height: 100,
    });
  });

  it('клампит отрицательные координаты, уменьшая размер', () => {
    expect(computeVerifySurfaceBounds(content, { x: -40, y: -20, width: 200, height: 150 }, 1, false)).toEqual({
      x: 0,
      y: 0,
      width: 160,
      height: 130,
    });
  });

  it('нулeвые/крошечные размеры и битые значения → null', () => {
    expect(computeVerifySurfaceBounds(content, { x: 0, y: 0, width: 0, height: 100 }, 1, false)).toBeNull();
    expect(computeVerifySurfaceBounds(content, { x: 1279, y: 0, width: 100, height: 100 }, 1, false)).toBeNull();
    expect(computeVerifySurfaceBounds(content, { x: Number.NaN, y: 0, width: 100, height: 100 }, 1, false)).toBeNull();
    expect(computeVerifySurfaceBounds(content, null, 1, false)).toBeNull();
    expect(computeVerifySurfaceBounds({ width: 4, height: 800 }, { x: 0, y: 0, width: 100, height: 100 }, 1, false)).toBeNull();
  });

  it('мини-плеер → null всегда', () => {
    expect(computeVerifySurfaceBounds(content, { x: 10, y: 10, width: 500, height: 400 }, 1, true)).toBeNull();
  });

  it('битый uiScale трактуется как 1', () => {
    const rect = { x: 10, y: 20, width: 300, height: 200 };
    expect(computeVerifySurfaceBounds(content, rect, 0, false)).toEqual(rect);
    expect(computeVerifySurfaceBounds(content, rect, Number.NaN, false)).toEqual(rect);
  });
});

describe('предъявление проверки (мок поверхности)', () => {
  it('загрузка → ожидание → пройдено; поверхность уничтожается', async () => {
    const { manager, phases } = makeManager();
    manager.setRect({ rect: { x: 390, y: 190, width: 500, height: 420 }, uiScale: 1 });
    const promise = manager.present({ mode: 'captcha', captchaUrl: 'https://geo.captcha-delivery.com/captcha/' });
    await promise;
    expect(phases).toEqual(['loading', 'waiting', 'passed']);
    expect(manager.isPresenting()).toBe(false);
    const view = hoisted.FakeWebContentsView.instances[0];
    expect(view.webContents.closed).toBe(true);
    expect(view.webContents.loadedUrls[0]).toContain('soundcloud.com/imprint');
  });

  it('отмена: промис отклоняется отменой, фаза cancelled, поверхность уничтожена', async () => {
    const { manager, phases } = makeManager();
    manager.setRect({ rect: { x: 390, y: 190, width: 500, height: 420 }, uiScale: 1 });
    const promise = manager.present({ mode: 'captcha' });
    // passAfter по умолчанию 2 — не даём пройти: большая задержка через passAfter
    hoisted.FakeWebContentsView.instances[0].webContents.passAfter = 999;
    await new Promise((r) => setTimeout(r, 60));
    expect(manager.cancel()).toBe(true);
    await expect(promise).rejects.toBeInstanceOf(VerifySurfaceCancelledError);
    expect(phases[phases.length - 1]).toBe('cancelled');
    expect(manager.isPresenting()).toBe(false);
    expect(hoisted.FakeWebContentsView.instances[0].webContents.closed).toBe(true);
    // Повторная отмена после завершения — честное false.
    expect(manager.cancel()).toBe(false);
  });

  it('жёсткая блокировка IP: отклонение с ipHint и фаза ip-blocked', async () => {
    const { manager, phases } = makeManager();
    manager.setRect({ rect: { x: 390, y: 190, width: 500, height: 420 }, uiScale: 1 });
    const promise = manager.present({ mode: 'initial' });
    hoisted.FakeWebContentsView.instances[0].webContents.frameResult = { blocked: true, ip: '203.0.113.7' };
    const err = await promise.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VerifySurfaceIpBlockedError);
    expect(err).toMatchObject({ ipHint: '203.0.113.7' });
    expect(phases).toContain('ip-blocked');
  });

  it('мини-плеер: предъявление отклоняется без создания поверхности', async () => {
    const before = hoisted.FakeWebContentsView.instances.length;
    const { manager } = makeManager({ mini: true });
    await expect(manager.present({ mode: 'captcha' })).rejects.toBeInstanceOf(VerifySurfaceMiniUnavailableError);
    expect(hoisted.FakeWebContentsView.instances.length).toBe(before);
  });
});

describe('отмена на уровне моста', () => {
  it('cancelCaptcha пробрасывает отмену и cancelActiveCaptcha очищается', async () => {
    let rejectPresent: ((err: Error) => void) | null = null;
    const surface = {
      present: () =>
        new Promise<void>((_resolve, reject) => {
          rejectPresent = reject;
        }),
      cancel: vi.fn(() => {
        rejectPresent?.(new VerifySurfaceCancelledError());
        return true;
      }),
    };
    const bridge = new SoundCloudWebBridge(
      () => null,
      () => null,
      () => null,
      surface as never,
    );
    const fakeWin = {
      isDestroyed: () => false,
      webContents: {
        mainFrame: { framesInSubtree: [{ executeJavaScript: async () => ({ blocked: false }) }] },
        executeJavaScript: async () => undefined,
      },
    };
    (bridge as unknown as { win: unknown }).win = fakeWin;

    const promise = (bridge as unknown as { showAndWaitForCaptcha: () => Promise<void> }).showAndWaitForCaptcha();
    // Дать методу дойти до present (после паузы 700 мс на ранний hard-IP чек)
    await vi.waitFor(() => expect(rejectPresent).not.toBeNull(), { timeout: 3000, interval: 50 });
    expect(bridge.cancelCaptcha()).toBe(true);
    await expect(promise).rejects.toBeInstanceOf(DataDomeCancelledError);
    expect((bridge as unknown as { cancelActiveCaptcha: unknown }).cancelActiveCaptcha).toBeNull();
    expect((bridge as unknown as { awaitingUserCaptcha: unknown }).awaitingUserCaptcha).toBe(false);
  });
});

describe('исходный инвариант: никаких видимых окон проверки', () => {
  const read = (rel: string): string => readFileSync(join(process.cwd(), rel), 'utf8');

  it('webBridge и verifySurface не показывают окно (show/focus/center) и не открывают сайт наружу', () => {
    for (const rel of ['src/main/soundcloud/webBridge.ts', 'src/main/soundcloud/verifySurface.ts']) {
      const src = read(rel);
      expect(src, rel).not.toMatch(/\bwin\.show\(\)/);
      expect(src, rel).not.toMatch(/\bwin\.focus\(\)/);
      expect(src, rel).not.toMatch(/centerWindowOnParent/);
      expect(src, rel).not.toMatch(/window\.open/);
      expect(src, rel).not.toMatch(/openExternal\(\s*['"`]https:\/\/soundcloud\.com/);
    }
  });
});
