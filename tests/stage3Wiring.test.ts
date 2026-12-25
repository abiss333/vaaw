/**
 * Контракты Этапа 3 (пункты 12–14): проводка в App.tsx/webBridge.ts.
 * Поведенческая часть (троттл, тайм-аут, 429, пул) покрыта юнит-тестами:
 * tests/timeThrottle.test.ts и tests/webBridgeFetch.test.ts.
 */
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('electron', () => ({
  BrowserWindow: class {},
  session: {
    fromPartition: () => ({}),
    defaultSession: {},
  },
}));

import { WEB_BRIDGE_MAX_CONCURRENT, WEB_BRIDGE_HTTP_TIMEOUT_MS } from '../src/main/soundcloud/webBridge';

const app = () => fs.readFileSync(path.join(__dirname, '../src/renderer/App.tsx'), 'utf8');

describe('пункт 12: onTimeUpdate не перерисовывает App на каждый тик', () => {
  it('onTimeUpdate коммитит React-state только через троттл', () => {
    const src = app();
    const idx = src.indexOf('onTimeUpdate: (cur, dur, buf) => {');
    expect(idx).toBeGreaterThan(-1);
    const block = src.slice(idx, idx + 300);
    expect(block).toContain('throttledTimeStateRef.current(cur, buf)');
    expect(block).not.toMatch(/^\s*setCurrentMs\(/m);
  });

  it('10-герцовая rAF-петля с getPositionMs удалена', () => {
    const src = app();
    expect(src).not.toContain('requestAnimationFrame(tick)');
    expect(src).not.toContain('startTransition');
  });

  it('seek/stop/конец трека гасят отложенный хвостовой вызов троттла', () => {
    const src = app();
    expect(src).toContain('function setCurrentMsNow(ms: number)');
    expect(src).toContain('throttledTimeStateRef.current.cancel();');
  });

  it('setCurrentMsNow коммитит в setCurrentMs и не вызывает сам себя (регрессия: бесконечная рекурсия)', () => {
    const src = app();
    const start = src.indexOf('function setCurrentMsNow(ms: number)');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n  }', start) + 5);
    expect(body).toContain('setCurrentMs(ms);');
    const declaration = body.slice(0, body.indexOf('{') + 1);
    const inner = body.slice(declaration.length);
    expect(inner).not.toContain('setCurrentMsNow(');
  });
});

describe('пункт 13: редкие экраны и окна — в ленивых чанках', () => {
  // Настройки и страница трека оставлены eager: их фотографируют visual-спецификации
  // (goToScene ждёт всего 700 мс) — ленивая подгрузка ломала бы эталонные скриншоты.
  const LAZY = [
    'MiniPlayerView', 'ImmersiveNowPlaying',
    'OnboardingWizard', 'AuthModal', 'LyricsModal', 'CustomizationModal',
    'NetworkModal', 'PlaylistPickerModal', 'SendTrackModal', 'ProfileImageEditor', 'ProfileTextEditor',
  ];

  it('ни один из редких компонентов не импортируется статически', () => {
    const src = app();
    for (const name of LAZY) {
      expect(src).not.toMatch(new RegExp(`^import \\{[^}]*\\b${name}\\b[^}]*\\} from`, 'm'));
    }
  });

  it('все редкие компоненты объявлены через React.lazy и обёрнуты в Suspense', () => {
    const src = app();
    for (const name of LAZY) {
      expect(src).toContain(`const ${name} = lazy(() => import('./components/${name}')`);
    }
    expect(src).toContain('<Suspense fallback={LAZY_SCREEN_FALLBACK}>');
    expect(src).toContain('<Suspense fallback={null}>');
  });
});

describe('пункт 14: webBridge', () => {
  it('ограничение параллелизма — около 4, зависший ses.fetch имеет тайм-аут', () => {
    expect(WEB_BRIDGE_MAX_CONCURRENT).toBe(4);
    expect(WEB_BRIDGE_HTTP_TIMEOUT_MS).toBeGreaterThan(0);
    expect(WEB_BRIDGE_HTTP_TIMEOUT_MS).toBeLessThanOrEqual(30_000);
  });
});
