import { describe, expect, it } from 'vitest';
import {
  classifyFailure,
  extractHttpStatus,
  deriveDiagnosisRows,
  failureCategoryLabel,
  HEALTH_MIN_CONSECUTIVE,
  HEALTH_MIN_IN_WINDOW,
  HEALTH_SIGNAL_TTL_MS,
  HEALTH_WINDOW,
  HealthTracker,
  verdictForCategory,
  type FailureCategory,
} from '../src/shared/health';

describe('extractHttpStatus', () => {
  it('вытаскивает статус из сообщений api.ts', () => {
    expect(extractHttpStatus('SoundCloud API HTTP 401: Сессия истекла')).toBe(401);
    expect(extractHttpStatus('SoundCloud API HTTP 503: upstream')).toBe(503);
    expect(extractHttpStatus('soundcloud вернул HTTP 429')).toBe(429);
  });
  it('распознаёт форму status: 500', () => {
    expect(extractHttpStatus('request failed, status: 500')).toBe(500);
  });
  it('нет статуса — null', () => {
    expect(extractHttpStatus('connect ECONNREFUSED')).toBeNull();
    expect(extractHttpStatus('')).toBeNull();
  });
});

describe('classifyFailure — по одиночному сигналу', () => {
  it('401 → session даже с маркерами сети', () => {
    expect(classifyFailure({ message: 'SoundCloud API HTTP 401: Сессия авторизации истекла' })).toBe('session');
  });
  it('429 → throttle', () => {
    expect(classifyFailure({ message: 'SoundCloud API HTTP 429: Too Many Requests' })).toBe('throttle');
  });
  it('403 → throttle (защита)', () => {
    expect(classifyFailure({ message: 'SoundCloud API HTTP 403: forbidden' })).toBe('throttle');
  });
  it('403 с captcha-delivery → throttle', () => {
    expect(classifyFailure({ message: 'SoundCloud API HTTP 403: <html>captcha-delivery.com</html>' })).toBe('throttle');
  });
  it('datadome без явного статуса → throttle', () => {
    expect(classifyFailure({ message: 'blocked by datadome' })).toBe('throttle');
  });
  it('5xx → upstream', () => {
    expect(classifyFailure({ message: 'SoundCloud API HTTP 500: oops' })).toBe('upstream');
    expect(classifyFailure({ message: 'SoundCloud API HTTP 503: oops' })).toBe('upstream');
  });
  it('DNS не находит адрес — network без прокси', () => {
    expect(classifyFailure({ message: 'getaddrinfo ENOTFOUND soundcloud.com' })).toBe('network');
    expect(classifyFailure({ message: 'getaddrinfo EAI_AGAIN soundcloud.com' })).toBe('network');
  });
  it('те же ошибки с выбранным прокси → proxy', () => {
    expect(classifyFailure({ message: 'getaddrinfo ENOTFOUND soundcloud.com', proxyInUse: true })).toBe('proxy');
    expect(classifyFailure({ message: 'connect ECONNREFUSED 127.0.0.1', proxyInUse: true })).toBe('proxy');
    expect(classifyFailure({ message: 'socket hang up', proxyInUse: true })).toBe('proxy');
  });
  it('таймаут — network напрямую, proxy через прокси', () => {
    expect(classifyFailure({ message: 'timeout of 15000ms exceeded' })).toBe('network');
    expect(classifyFailure({ message: 'timeout of 15000ms exceeded', proxyInUse: true })).toBe('proxy');
  });
  it('отказ соединения напрямую — network', () => {
    expect(classifyFailure({ message: 'connect ECONNREFUSED 10.0.0.1:443' })).toBe('network');
  });
  it('target=proxy всегда proxy (ошибка на этапе соединения с прокси)', () => {
    expect(classifyFailure({ message: 'timeout', target: 'proxy' })).toBe('proxy');
  });
  it('client_id и формат — upstream (что-то изменилось на стороне SoundCloud)', () => {
    expect(classifyFailure({ message: 'Не найдены JS-бандлы SoundCloud для получения client_id' })).toBe('upstream');
    expect(classifyFailure({ message: 'SoundCloud не выдал рабочий client_id' })).toBe('upstream');
    expect(classifyFailure({ message: 'Unexpected token < in JSON at position 0' })).toBe('upstream');
  });
  it('clientId + явная сетевая ошибка → network/proxy, а не upstream', () => {
    expect(classifyFailure({ message: 'connect ECONNREFUSED 10.0.0.1:443', target: 'clientId' })).toBe('network');
    expect(classifyFailure({ message: 'connect ECONNREFUSED 127.0.0.1:1080', target: 'clientId', proxyInUse: true })).toBe('proxy');
  });
  it('пустое/незнакомое сообщение → unknown', () => {
    expect(classifyFailure({ message: '' })).toBe('unknown');
    expect(classifyFailure({ message: 'ошибка валидации поля' })).toBe('unknown');
  });
});

const signal = (message: string, extra: Partial<Parameters<HealthTracker['record']>[0]> = {}) =>
  ({ message, ...extra });

describe('HealthTracker — серия, а не одиночка', () => {
  const makeTracker = () => {
    let now = 1_000_000;
    const tracker = new HealthTracker(() => now);
    return { tracker, advance: (ms: number) => { now += ms; } };
  };

  it('единичный сбой тревоги не вызывает', () => {
    const { tracker } = makeTracker();
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    expect(tracker.verdict()).toBeNull();
  });

  it('порог «2 из последних 5» — две одинаковые ошибки дают вердикт', () => {
    const { tracker } = makeTracker();
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    expect(tracker.verdict()?.category).toBe('session');
  });

  it('порог «3 подряд»', () => {
    const { tracker } = makeTracker();
    expect(HEALTH_MIN_CONSECUTIVE).toBe(3);
    for (let i = 0; i < HEALTH_MIN_CONSECUTIVE; i += 1) {
      tracker.record(signal('getaddrinfo ENOTFOUND soundcloud.com'));
    }
    expect(tracker.verdict()?.category).toBe('network');
  });

  it('unknown-сигналы серию не поддерживают', () => {
    const { tracker } = makeTracker();
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    tracker.record(signal('какая-то непонятная локальная ошибка'));
    expect(tracker.verdict()).toBeNull();
  });

  it('разные категории без большинства — null', () => {
    const { tracker } = makeTracker();
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    tracker.record(signal('getaddrinfo ENOTFOUND soundcloud.com'));
    expect(tracker.verdict()).toBeNull();
  });

  it('2-of-5 с чередованием unknown: network, unknown, network → network', () => {
    const { tracker } = makeTracker();
    tracker.record(signal('getaddrinfo ENOTFOUND soundcloud.com'));
    tracker.record(signal('непонятная локальная ошибка'));
    tracker.record(signal('getaddrinfo ENOTFOUND soundcloud.com'));
    expect(tracker.verdict()?.category).toBe('network');
  });

  it('окно — последние HEALTH_WINDOW сигналов', () => {
    const { tracker } = makeTracker();
    expect(HEALTH_MIN_IN_WINDOW).toBe(2);
    expect(HEALTH_WINDOW).toBe(5);
    // 3 session подряд + 1 network → серия session (3 подряд), затем окно заполняется network'ами
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    tracker.record(signal('getaddrinfo ENOTFOUND soundcloud.com'));
    // 2-of-5: session 2 из 3 → session выигрывает по последним 3-5? окно = все 3, session:2, network:1 → session
    expect(tracker.verdict()?.category).toBe('session');
  });

  it('устаревшие сигналы забываются', () => {
    const { tracker, advance } = makeTracker();
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    advance(HEALTH_SIGNAL_TTL_MS + 1000);
    expect(tracker.verdict()).toBeNull();
    expect(tracker.size()).toBe(0);
  });

  it('clear() сбрасывает серию (успешный вход/диагностика)', () => {
    const { tracker } = makeTracker();
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    tracker.record(signal('SoundCloud API HTTP 401: expired'));
    tracker.clear();
    expect(tracker.verdict()).toBeNull();
  });

  it('proxyInUse даёт proxy-вердикт, а не network', () => {
    const { tracker } = makeTracker();
    tracker.record(signal('connect ECONNREFUSED 127.0.0.1:1080', { proxyInUse: true }));
    tracker.record(signal('connect ECONNREFUSED 127.0.0.1:1080', { proxyInUse: true }));
    expect(tracker.verdict()?.category).toBe('proxy');
  });

  it('таймаут-серия через прокси → proxy с кнопкой «Проверить прокси»', () => {
    const { tracker } = makeTracker();
    for (let i = 0; i < HEALTH_MIN_CONSECUTIVE; i += 1) {
      tracker.record(signal('timeout of 15000ms exceeded', { proxyInUse: true }));
    }
    const verdict = tracker.verdict();
    expect(verdict?.primaryAction).toBe('check-proxy');
    expect(verdict?.primaryLabel).toBe('Проверить прокси');
  });
});

describe('verdictForCategory', () => {
  it('unknown → null', () => {
    expect(verdictForCategory('unknown', 5)).toBeNull();
  });
  it('каждая категория: 2–4 шага, непустая кнопка, заголовок', () => {
    const categories: FailureCategory[] = ['network', 'proxy', 'session', 'throttle', 'upstream'];
    for (const category of categories) {
      const verdict = verdictForCategory(category, 2);
      expect(verdict, category).not.toBeNull();
      expect(verdict!.hints.length, category).toBeGreaterThanOrEqual(2);
      expect(verdict!.hints.length, category).toBeLessThanOrEqual(4);
      expect(verdict!.primaryLabel.length, category).toBeGreaterThan(0);
      expect(verdict!.headline.length, category).toBeGreaterThan(0);
      expect(verdict!.count).toBe(2);
    }
  });
  it('кнопки соответствуют категориям', () => {
    expect(verdictForCategory('session', 2)?.primaryAction).toBe('relogin');
    expect(verdictForCategory('session', 2)?.primaryLabel).toBe('Войти заново');
    expect(verdictForCategory('proxy', 2)?.primaryAction).toBe('check-proxy');
    expect(verdictForCategory('network', 2)?.primaryAction).toBe('retry');
    expect(verdictForCategory('throttle', 2)?.primaryAction).toBe('retry');
    expect(verdictForCategory('upstream', 2)?.primaryAction).toBe('retry');
  });
  it('метка категории есть у каждой из шести', () => {
    for (const category of ['network', 'proxy', 'session', 'throttle', 'upstream', 'unknown'] as FailureCategory[]) {
      expect(failureCategoryLabel(category).length, category).toBeGreaterThan(0);
    }
  });
  it('hints не содержат секретов/токенов', () => {
    const categories: FailureCategory[] = ['network', 'proxy', 'session', 'throttle', 'upstream'];
    for (const category of categories) {
      const verdict = verdictForCategory(category, 1);
      for (const hint of verdict!.hints) {
        expect(hint).not.toMatch(/oauth_token|authorization|cookie|bearer|password/i);
      }
    }
  });
});

describe('deriveDiagnosisRows', () => {
  const direct = { activeMode: 'direct' as const };

  it('нет диагностики — пять строк, всё «нет данных» (proxy = прямое подключение)', () => {
    const rows = deriveDiagnosisRows({ ...direct });
    expect(rows.map((r) => r.id)).toEqual(['internet', 'dns', 'proxy', 'session', 'soundcloud']);
    expect(rows.find((r) => r.id === 'internet')?.state).toBe('unknown');
    expect(rows.find((r) => r.id === 'proxy')?.state).toBe('ok');
    expect(rows.find((r) => r.id === 'session')?.state).toBe('unknown');
  });

  it('всё в порядке, прямое подключение', () => {
    const rows = deriveDiagnosisRows({
      ...direct,
      diagnostics: { webReachable: true, dnsReachable: true, proxyReachable: true, apiReachable: true, latencyMs: 120 },
      authState: { isAuthenticated: true, isDemoMode: false },
    });
    for (const row of rows) expect(row.state, row.id).toBe('ok');
    expect(rows.find((r) => r.id === 'proxy')?.detail).toContain('прямое');
  });

  it('прокси не отвечает', () => {
    const rows = deriveDiagnosisRows({
      activeMode: 'singbox-uri',
      diagnostics: { webReachable: false, dnsReachable: true, proxyReachable: false, apiReachable: false },
      authState: { isAuthenticated: true, isDemoMode: false },
    });
    expect(rows.find((r) => r.id === 'proxy')?.state).toBe('fail');
    expect(rows.find((r) => r.id === 'internet')?.state).toBe('fail');
  });

  it('DNS упал, но выбран прокси — «проверяется через прокси», не fail', () => {
    const rows = deriveDiagnosisRows({
      activeMode: 'proxy',
      diagnostics: { webReachable: true, dnsReachable: false, proxyReachable: true, apiReachable: true },
      authState: { isAuthenticated: true, isDemoMode: false },
    });
    const dns = rows.find((r) => r.id === 'dns');
    expect(dns?.state).toBe('unknown');
    expect(dns?.detail).toContain('прокси');
  });

  it('DNS упал на прямом подключении — fail', () => {
    const rows = deriveDiagnosisRows({
      ...direct,
      diagnostics: { webReachable: false, dnsReachable: false, proxyReachable: true, apiReachable: false },
      authState: { isAuthenticated: true, isDemoMode: false },
    });
    expect(rows.find((r) => r.id === 'dns')?.state).toBe('fail');
  });

  it('сессия отклонена (401) — fail с подсказкой', () => {
    const rows = deriveDiagnosisRows({
      ...direct,
      authState: { isAuthenticated: false, isDemoMode: false, error: 'HTTP 401: Сессия авторизации истекла' },
    });
    expect(rows.find((r) => r.id === 'session')?.state).toBe('fail');
  });

  it('демо-режим — сессия ok', () => {
    const rows = deriveDiagnosisRows({
      ...direct,
      authState: { isAuthenticated: false, isDemoMode: true },
    });
    expect(rows.find((r) => r.id === 'session')?.state).toBe('ok');
  });

  it('client_id не прошёл — соответствующая причина в детали', () => {
    const rows = deriveDiagnosisRows({
      ...direct,
      diagnostics: { webReachable: true, dnsReachable: true, proxyReachable: true, apiReachable: false, clientIdValid: false },
      authState: { isAuthenticated: true, isDemoMode: false },
    });
    const sc = rows.find((r) => r.id === 'soundcloud');
    expect(sc?.state).toBe('fail');
    expect(sc?.detail).toContain('client_id');
  });
});
