/**
 * Переключение сети: apply с чистыми кэшами, ретраи проверки туннеля,
 * переходные ошибки первых 3 секунд, watchdog online/offline (light check → один re-apply).
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => {
  const tmp = { dir: '' };
  return {
    tmp,
    httpRequest: vi.fn(),
    waitForTcpPort: vi.fn(),
    clientStart: vi.fn(),
    auxStart: vi.fn(),
    stop: vi.fn(async () => undefined),
    getActivePort: vi.fn(() => 17890 as number | null),
    defaultClearHostResolverCache: vi.fn(async () => undefined),
    persistClearHostResolverCache: vi.fn(async () => undefined),
    defaultSetProxy: vi.fn(async () => undefined),
    persistSetProxy: vi.fn(async () => undefined),
    defaultCloseAllConnections: vi.fn(),
    persistCloseAllConnections: vi.fn(),
    online: { value: true },
  };
});

vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.tmp.dir,
    getAppPath: () => '/tmp/driftune-test-app',
    get isPackaged() { return false; },
    getLocale: () => 'ru',
    on: vi.fn(),
    quit: vi.fn(),
    exit: vi.fn(),
  },
  net: { isOnline: () => mocks.online.value },
  session: {
    defaultSession: {
      setProxy: mocks.defaultSetProxy,
      clearHostResolverCache: mocks.defaultClearHostResolverCache,
      closeAllConnections: mocks.defaultCloseAllConnections,
    },
    fromPartition: () => ({
      setProxy: mocks.persistSetProxy,
      clearHostResolverCache: mocks.persistClearHostResolverCache,
      closeAllConnections: mocks.persistCloseAllConnections,
    }),
  },
}));

vi.mock('../src/main/network/httpClient', () => ({
  httpRequest: mocks.httpRequest,
  SOUNDCLOUD_USER_AGENT: 'ua',
  SOUNDCLOUD_SEC_CH_UA: 'sec',
  prepareRedirect: vi.fn(),
}));

vi.mock('../src/main/network/singboxManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/main/network/singboxManager')>();
  class MockSingBoxManager {
    private id: string;
    constructor(instanceId = 'client') { this.id = instanceId; }
    start = vi.fn(async () => {
      if (this.id === 'client') return mocks.clientStart();
      return mocks.auxStart();
    });
    stop = mocks.stop;
    getLogs = () => [] as string[];
    getActivePort = () => mocks.getActivePort();
  }
  return {
    ...actual,
    SingBoxManager: MockSingBoxManager,
    findSingBoxBinary: () => ({ found: true, path: '/fake/sing-box', version: '1.12.0' }),
    waitForTcpPort: mocks.waitForTcpPort,
  };
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setLanguage, t } from '../src/i18n';
import {
  ProxyManager,
  tunnelRetryDelayMs,
  TUNNEL_CHECK_RETRY_DELAYS_MS,
  TUNNEL_CHECK_ATTEMPTS,
  TUNNEL_CHECK_TIMEOUT_MS,
  TRANSITIONAL_WINDOW_MS,
} from '../src/main/network/proxyManager';
import { isTransitionalNetworkError, isTransitionalNetworkCode, networkErrorCode } from '../src/shared/networkProbe';
import { NetworkMonitor } from '../src/main/network/networkMonitor';
import { isSingBoxReadyLine } from '../src/main/network/singboxManager';
import type { AppSettings } from '../src/shared/types';

const netError = (code: string) => Object.assign(new Error(`connect ${code} 203.0.113.1:443`), { code });

const singboxProfile = {
  id: 'singbox-vless',
  name: 'Test VPN',
  mode: 'singbox-uri' as const,
  proxyUrl: '',
  uri: 'vless://uuid@example.com:443?security=tls&sni=example.com#test',
  localPort: 17890,
};
const directProfile = {
  id: 'direct',
  name: 'Прямое',
  mode: 'direct' as const,
  proxyUrl: '',
  uri: '',
  localPort: 17890,
};
const settingsWith = (profile: typeof singboxProfile | typeof directProfile): AppSettings =>
  ({
    activeProfileId: profile.id,
    profiles: [profile],
    autoConnectProxy: true,
  } as unknown as AppSettings);

beforeEach(async () => {
  mocks.tmp.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-network-test-'));
  await setLanguage('ru');
  vi.clearAllMocks();
  mocks.getActivePort.mockReturnValue(17890);
  mocks.stop.mockResolvedValue(undefined as never);
  mocks.clientStart.mockResolvedValue({ endpoint: 'socks5h://127.0.0.1:17890', binaryPath: '/fake/sing-box', version: '1.12.0' });
  mocks.waitForTcpPort.mockResolvedValue(true);
  fs.writeFileSync(path.join(mocks.tmp.dir, 'x'), 'x'); // userData валиден
});
afterEach(() => {
  fs.rmSync(mocks.tmp.dir, { recursive: true, force: true });
});

describe('tunnelRetryDelayMs — backoff ladder 400/800/1600', () => {
  it('возвращает 400/800/1600 для попыток 1/2/3', () => {
    expect(tunnelRetryDelayMs(1)).toBe(400);
    expect(tunnelRetryDelayMs(2)).toBe(800);
    expect(tunnelRetryDelayMs(3)).toBe(1600);
    expect(TUNNEL_CHECK_RETRY_DELAYS_MS).toEqual([400, 800, 1600]);
  });
  it('параметры проверки: 3 попытки, таймаут 4–5 с, окно переходных ошибок 3 с', () => {
    expect(TUNNEL_CHECK_ATTEMPTS).toBe(3);
    expect(TUNNEL_CHECK_TIMEOUT_MS).toBeGreaterThanOrEqual(4000);
    expect(TUNNEL_CHECK_TIMEOUT_MS).toBeLessThanOrEqual(5000);
    expect(TRANSITIONAL_WINDOW_MS).toBe(3000);
  });
});

describe('isTransitionalNetworkError — классификация переходных ошибок', () => {
  it.each(['ENETUNREACH', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET'])('%s — переходная', (code) => {
    expect(isTransitionalNetworkError(netError(code))).toBe(true);
    expect(isTransitionalNetworkCode(code)).toBe(true);
    expect(networkErrorCode(netError(code))).toBe(code);
  });
  it.each(['ECONNREFUSED', 'ETIMEDOUT', 'CERT_HAS_EXPIRED'])('%s — не переходная', (code) => {
    expect(isTransitionalNetworkError(netError(code))).toBe(false);
  });
  it('достаёт код из cause', () => {
    expect(networkErrorCode(Object.assign(new Error('Request failed'), { cause: { code: 'EAI_AGAIN' } }))).toBe('EAI_AGAIN');
  });
});

describe('applySettings — полный сброс кэшей на каждый apply (1)', () => {
  it('прямое подключение: агенты/DNS/host-resolver обеих сессий сбрасываются', async () => {
    const pm = new ProxyManager();
    const status = await pm.applySettings(settingsWith(directProfile));
    expect(status.state).toBe('connected');
    expect(mocks.defaultClearHostResolverCache).toHaveBeenCalledTimes(1);
    expect(mocks.persistClearHostResolverCache).toHaveBeenCalledTimes(1);
    expect(mocks.defaultSetProxy).toHaveBeenCalledWith({ mode: 'direct' });
    expect(mocks.persistSetProxy).toHaveBeenCalledWith({ mode: 'direct' });
  });

  it('после setProxy обе сессии закрывают висящие соединения (часть 1, п.3)', async () => {
    const pm = new ProxyManager();
    await pm.applySettings(settingsWith(directProfile));
    expect(mocks.defaultCloseAllConnections).toHaveBeenCalledTimes(1);
    expect(mocks.persistCloseAllConnections).toHaveBeenCalledTimes(1);
    // Сначала правила прокси, затем разрыв старых соединений.
    expect(mocks.defaultSetProxy.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.defaultCloseAllConnections.mock.invocationCallOrder[0]
    );
  });

  it('sing-box apply: сброс host-resolver тоже вызывается', async () => {
    mocks.httpRequest.mockResolvedValueOnce({ status: 200 });
    const pm = new ProxyManager();
    const status = await pm.applySettings(settingsWith(singboxProfile));
    expect(status.state).toBe('connected');
    expect(mocks.defaultClearHostResolverCache).toHaveBeenCalled();
    expect(mocks.persistClearHostResolverCache).toHaveBeenCalled();
  });
});

describe('applySettings — ретраи проверки туннеля (2, 3, 4)', () => {
  it('проверка падает дважды (ENETUNREACH), затем успех: connected с attempt=3, sing-box НЕ перезапускался', async () => {
    mocks.httpRequest
      .mockRejectedValueOnce(netError('ENETUNREACH'))
      .mockRejectedValueOnce(netError('ENETUNREACH'))
      .mockResolvedValueOnce({ status: 200 });
    const pm = new ProxyManager();
    const phases: Array<string | undefined> = [];
    pm.onStatusChange((s) => phases.push(s.phase));
    const status = await pm.applySettings(settingsWith(singboxProfile));
    expect(status.state).toBe('connected');
    expect(status.attempt).toBe(3);
    expect(status.phase).toBeUndefined();
    // фаза «Сеть ещё переключается, повтор» показывалась на повторах
    expect(phases.join('\n')).toContain('Сеть ещё переключается, повтор 2 из 3');
    expect(phases.join('\n')).toContain('Сеть ещё переключается, повтор 3 из 3');
    // sing-box поднялся один раз, повторные проверки шли без перезапуска
    expect(mocks.clientStart).toHaveBeenCalledTimes(1);
    expect(mocks.httpRequest).toHaveBeenCalledTimes(3);
  });

  it('непереходная ошибка (HTTP 403): retry с фазой «не отвечает», финальная ошибка после исчерпания', async () => {
    mocks.httpRequest.mockResolvedValue({ status: 403 });
    const pm = new ProxyManager();
    const phases: Array<string | undefined> = [];
    pm.onStatusChange((s) => phases.push(s.phase));
    const status = await pm.applySettings(settingsWith(singboxProfile));
    expect(status.state).toBe('error');
    expect(status.lastError).toContain('403');
    expect(status.attempt).toBeUndefined();
    expect(status.phase).toBeUndefined();
    expect(phases.join('\n')).toContain('Туннель не отвечает, повтор 2 из 3');
    expect(mocks.clientStart).toHaveBeenCalledTimes(1); // не рестартовали при живом процессе
    expect(mocks.httpRequest).toHaveBeenCalledTimes(3);
  });

  it('переходная ошибка до исчерпания попыток не приводит к ошибке — connecting держится до конца', async () => {
    mocks.httpRequest.mockRejectedValue(netError('EAI_AGAIN'));
    const pm = new ProxyManager();
    const states: string[] = [];
    pm.onStatusChange((s) => states.push(s.state));
    const status = await pm.applySettings(settingsWith(singboxProfile));
    expect(status.state).toBe('error');
    // до финальной ошибки все промежуточные статусы — connecting
    expect(states.filter((s) => s !== 'connecting' && s !== 'error')).toEqual([]);
    expect(mocks.httpRequest).toHaveBeenCalledTimes(3);
  });

  it('sing-box перезапускается ТОЛЬКО если процесс умер / порт пропал', async () => {
    mocks.getActivePort.mockReturnValue(null); // процесс мёртв
    mocks.httpRequest.mockResolvedValue({ status: 503 });
    const pm = new ProxyManager();
    const status = await pm.applySettings(settingsWith(singboxProfile));
    expect(status.state).toBe('error');
    // первый start + два перезапуска перед повторами (попытки 2 и 3, процесс мёртв оба раза)
    expect(mocks.clientStart).toHaveBeenCalledTimes(3);
  });

  it('свежий не-keepAlive агент: в проверке не используется кэшированный keepAlive-агент', async () => {
    mocks.httpRequest.mockResolvedValueOnce({ status: 200 });
    const pm = new ProxyManager();
    pm.getAgent(); // прогреем кэш (keepAlive)
    await pm.applySettings(settingsWith(singboxProfile));
    // агент, переданный в проверку, — НЕ тот же объект, что кэшированный keepAlive-агент
    const agentPassedToCheck = mocks.httpRequest.mock.calls[0]?.[1]?.agent;
    expect(agentPassedToCheck).toBeTruthy();
    expect(agentPassedToCheck).not.toBe(pm.getAgent());
    expect(agentPassedToCheck.keepAlive).toBe(false);
  });

  it('успех с первой попытки: attempt не выставляется, startup.log без «после повтора»', async () => {
    mocks.httpRequest.mockResolvedValueOnce({ status: 200 });
    const pm = new ProxyManager();
    const status = await pm.applySettings(settingsWith(singboxProfile));
    expect(status.attempt).toBeUndefined();
    const logPath = path.join(mocks.tmp.dir, 'startup.log');
    const startupLog = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
    expect(startupLog).not.toContain('after retry');
  });

  it('успех после повтора: startup.log фиксирует «после повтора» (attempt 2 из 3)', async () => {
    mocks.httpRequest
      .mockRejectedValueOnce(netError('ECONNRESET'))
      .mockResolvedValueOnce({ status: 200 });
    const pm = new ProxyManager();
    const status = await pm.applySettings(settingsWith(singboxProfile));
    expect(status.attempt).toBe(2);
    const startupLog = fs.readFileSync(path.join(mocks.tmp.dir, 'startup.log'), 'utf8');
    expect(startupLog).toContain('attempt 2 of 3');
  });
});

describe('NetworkMonitor — легкая проверка и один re-apply (6)', () => {
  const stubProxyManager = (overrides: Record<string, unknown> = {}) => ({
    getStatus: () => ({ state: 'disconnected' as const }),
    resetNetworkCaches: vi.fn(async () => undefined),
    getActiveEndpoint: () => 'socks5h://127.0.0.1:17890',
    getAgent: () => undefined,
    isSessionProxyActive: () => true,
    applySettings: vi.fn(async () => ({ state: 'connected' as const })),
    ...overrides,
  });
  const proxySettings = () => ({
    autoConnectProxy: true,
    activeProfileId: 'singbox-vless',
    profiles: [{ id: 'singbox-vless', mode: 'singbox-uri' }],
  });

  it('две неудачи light check подряд → один повторный apply через 1 с (никогда direct)', async () => {
    vi.useFakeTimers();
    try {
      mocks.waitForTcpPort.mockResolvedValue(false); // TCP не отвечает
      const pm = stubProxyManager();
      const monitor = new NetworkMonitor({ proxyManager: pm as never, getSettings: proxySettings as never });
      monitor.handleOsNetworkChange(true);
      await vi.advanceTimersByTimeAsync(0);
      monitor.handleOsNetworkChange(true);
      await vi.advanceTimersByTimeAsync(0);
      // вторая неудача планирует re-apply через 1 с
      await vi.advanceTimersByTimeAsync(1000);
      expect(pm.applySettings).toHaveBeenCalledTimes(1);
      // настройки применяются как есть — маршрут не подменяется на direct
      expect(pm.applySettings).toHaveBeenCalledWith(proxySettings());
      monitor.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('proxy выключен: light check падает, re-apply НЕ планируется', async () => {
    vi.useFakeTimers();
    try {
      mocks.waitForTcpPort.mockResolvedValue(false);
      const pm = stubProxyManager();
      const monitor = new NetworkMonitor({
        proxyManager: pm as never,
        getSettings: () => ({ autoConnectProxy: false, activeProfileId: 'singbox-vless', profiles: [{ id: 'singbox-vless', mode: 'singbox-uri' }] }) as never,
      });
      monitor.handleOsNetworkChange(false);
      await vi.advanceTimersByTimeAsync(0);
      monitor.handleOsNetworkChange(true);
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(5000);
      expect(pm.applySettings).not.toHaveBeenCalled();
      monitor.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('успешная light check сбрасывает счётчик сбоев (re-apply не планируется)', async () => {
    vi.useFakeTimers();
    try {
      mocks.waitForTcpPort.mockResolvedValue(true);
      mocks.httpRequest.mockResolvedValue({ status: 200 });
      const pm = stubProxyManager();
      const monitor = new NetworkMonitor({ proxyManager: pm as never, getSettings: proxySettings as never });
      monitor.handleOsNetworkChange(true);
      await vi.advanceTimersByTimeAsync(0);
      monitor.handleOsNetworkChange(true);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(pm.applySettings).not.toHaveBeenCalled();
      monitor.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('сигнал сети всегда сбрасывает кэши (resetNetworkCaches вызывается)', async () => {
    const pm = stubProxyManager();
    mocks.waitForTcpPort.mockResolvedValue(true);
    mocks.httpRequest.mockResolvedValue({ status: 200 });
    const monitor = new NetworkMonitor({ proxyManager: pm as never, getSettings: proxySettings as never });
    monitor.handleOsNetworkChange(true);
    await vi.waitFor(() => {
      expect(pm.resetNetworkCaches).toHaveBeenCalled();
    });
    monitor.stop();
  });
});

describe('isSingBoxReadyLine — предикат готовности sing-box (7)', () => {
  it('распознаёт строки запуска', () => {
    expect(isSingBoxReadyLine('sing-box started')).toBe(true);
    expect(isSingBoxReadyLine('INFO inbound/mixed[ms-in]: started at 127.0.0.1:17890')).toBe(true);
    expect(isSingBoxReadyLine('sing-box is ready')).toBe(true);
  });
  it('не считает фатальные строки готовностью', () => {
    expect(isSingBoxReadyLine('fatal: bind: address already in use')).toBe(false);
    expect(isSingBoxReadyLine('error: config check failed')).toBe(false);
    expect(isSingBoxReadyLine('')).toBe(false);
    expect(isSingBoxReadyLine('   ')).toBe(false);
  });
});

describe('t() фаз — строки существуют во всех локалях (через ru-проверку)', () => {
  it('phase.switching = «Сеть ещё переключается, повтор N из 3»', () => {
    expect(t('network.phase.switching', { attempt: 2 })).toBe('Сеть ещё переключается, повтор 2 из 3');
  });
  it('connectedAfterRetry = «Подключено после повтора»', () => {
    expect(t('network.connectedAfterRetry')).toBe('Подключено после повтора');
  });
});
