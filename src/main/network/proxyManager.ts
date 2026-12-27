import type { Agent } from 'node:http';
import { promises as dnsPromises } from 'node:dns';
import net from 'node:net';
import { app, session } from 'electron';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { classifyNetworkProbeFailure, classifyNetworkProbeFailureCode, isTransitionalNetworkCode, networkErrorCode, type NetworkProbeSubject } from '../../shared/networkProbe';
import { detectDpiConflict, isRealityHandshakeFailureLog, type DpiConflictSource } from '../../shared/dpiConflict';
import { singBoxOptionsForProfile } from '../../shared/proxyParser';
import { listWindowsProcessNames, listWinDivertServices } from './processScan';
import { SocksProxyAgent } from 'socks-proxy-agent';
import type {
  AppSettings,
  ConnectionStatus,
  NetworkDiagnostics,
  NetworkFailureReason,
  ProxyProfile,
} from '../../shared/types';
import { httpRequest } from './httpClient';
import { clearDnsFallbackCache } from './dnsFallback';
import { clearProxyServerCache, resolveProxyServer } from './serverResolve';
import { findSingBoxBinary, SingBoxManager, waitForTcpPort } from './singboxManager';
import { logStartup } from '../startupLog';
import { t } from '../../i18n';

/** Проверка туннеля после apply: свежий (не keepAlive) агент, короткий таймаут 4.5 с. */
export const TUNNEL_CHECK_TIMEOUT_MS = 4500;
/** Полная диагностика (настройки сети) — как раньше, 9 с с keepAlive-агентом. */
export const DIAGNOSTICS_CHECK_TIMEOUT_MS = 9000;
export const TUNNEL_CHECK_ATTEMPTS = 3;
/** Backoff между попытками проверки: 400 / 800 / 1600 мс (cap). */
export const TUNNEL_CHECK_RETRY_DELAYS_MS = [400, 800, 1600] as const;
/** В первые 3 с после apply переходные ошибки сети считаем переключением, а не сбоем. */
export const TRANSITIONAL_WINDOW_MS = 3000;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
/** После такого простоя кэшированные keepAlive-агенты сбрасываются: первое соединение — всегда новое. */
export const AGENT_IDLE_RESET_MS = 180_000;
/** Как часто можно перечитывать список процессов Windows для детекта конфликта. */
const DPI_SCAN_TTL_MS = 60_000;
/** Задержка перед повтором: attempt — номер только что проваленной попытки (1-based). */
export function tunnelRetryDelayMs(attempt: number): number {
  const index = Math.min(Math.max(attempt - 1, 0), TUNNEL_CHECK_RETRY_DELAYS_MS.length - 1);
  return TUNNEL_CHECK_RETRY_DELAYS_MS[index];
}

class TunnelCheckError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'TunnelCheckError';
    this.code = code;
  }
}

export function explainProxyError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/socks.*(?:rejected|failure|refused)/i.test(text)) {
    return t('network.error.socksRejected') + ' (' + text + ')';
  }
  return text;
}

export class ProxyManager {
  private agentCache = new Map<string, Agent>();
  private agentFor(endpoint: string): Agent {
    const cached = this.agentCache.get(endpoint);
    if (cached) return cached;
    const agent = endpoint.startsWith('socks') ? new SocksProxyAgent(endpoint, { keepAlive: true }) : new HttpsProxyAgent(endpoint, { keepAlive: true });
    if (this.agentCache.size >= 4) { for (const old of this.agentCache.values()) old.destroy(); this.agentCache.clear(); }
    this.agentCache.set(endpoint, agent);
    return agent;
  }
  private singBox = new SingBoxManager('client');
  private auxSingBox = new SingBoxManager('geo-bypass');
  private activeProxyEndpoint: string | null = null;
  private geoBypassEndpoint: string | null = null;
  private geoBypassProfileSig: string | null = null;
  private geoBypassInitPromise: Promise<Agent | undefined> | null = null;
  private activeCredentials: { username: string; password: string } | null = null;
  private status: ConnectionStatus;
  private listeners = new Set<(status: ConnectionStatus) => void>();
  /** Когда начался текущий applySettings — окно переходных ошибок (первые 3 с). */
  private applyStartedAt = 0;
  /** Мутекс применений: apply сериализуются, чтобы watchdog/тумблер/resume не гоняли stop/start sing-box одновременно. */
  private applyChain: Promise<unknown> = Promise.resolve();
  private lastAgentActivityAt = 0;
  private consecutiveHandshakeFailures = 0;
  private dpiSources: DpiConflictSource[] = [];
  private dpiScanAt = 0;
  private dpiProcesses: string[] = [];
  private dpiServices: string[] = [];

  constructor() {
    const bin = findSingBoxBinary();
    this.status = {
      state: 'disconnected',
      activeMode: 'direct',
      activeProfileName: t('network.directConnection'),
      singBoxAvailable: bin.found,
      singBoxPath: bin.path,
      singBoxVersion: bin.version,
      logs: [],
    };

    app.on('login', (event, _webContents, _request, authInfo, callback) => {
      if (authInfo.isProxy && this.activeCredentials) {
        event.preventDefault();
        callback(this.activeCredentials.username, this.activeCredentials.password);
      }
    });
  }

  onStatusChange(cb: (status: ConnectionStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emitStatus(): void {
    this.status = {
      ...this.status,
      logs: this.singBox.getLogs(),
      dpiConflict: this.dpiSources.length ? { sources: [...this.dpiSources] } : undefined,
      handshakeFailures: this.consecutiveHandshakeFailures > 0 ? this.consecutiveHandshakeFailures : undefined,
    };
    for (const cb of this.listeners) {
      cb(this.status);
    }
  }

  getStatus(): ConnectionStatus {
    return {
      ...this.status,
      logs: this.singBox.getLogs(),
      dpiConflict: this.dpiSources.length ? { sources: [...this.dpiSources] } : undefined,
      handshakeFailures: this.consecutiveHandshakeFailures > 0 ? this.consecutiveHandshakeFailures : undefined,
    };
  }

  /**
   * Активен ли Electron session proxy (state=connected и профиль не direct):
   * renderer (<audio>, hls.js, img) идёт через профиль напрямую, без локального ретранслятора.
   */
  isSessionProxyActive(): boolean {
    return (
      this.status.state === 'connected' &&
      this.status.activeMode !== 'direct' &&
      Boolean(this.activeProxyEndpoint)
    );
  }

  getAgent(): Agent | undefined {
    if (!this.activeProxyEndpoint) return undefined;
    // Первое соединение после долгого простоя — новым: пул мог держать мёртвые сокеты.
    const now = Date.now();
    if (
      this.agentCache.size > 0 &&
      this.lastAgentActivityAt > 0 &&
      now - this.lastAgentActivityAt > AGENT_IDLE_RESET_MS
    ) {
      this.destroyAgents();
    }
    this.lastAgentActivityAt = now;
    return this.agentFor(this.activeProxyEndpoint);
  }

  /**
   * Локальный детект возможного конфликта с DPI-обходчиком: логи sing-box +
   * (с троттлингом) список процессов Windows и служба WinDivert. Без сети.
   */
  private async refreshDpiConflict(): Promise<void> {
    const now = Date.now();
    if (this.dpiScanAt === 0 || now - this.dpiScanAt > DPI_SCAN_TTL_MS) {
      this.dpiScanAt = now;
      try {
        this.dpiProcesses = await listWindowsProcessNames();
      } catch {
        this.dpiProcesses = [];
      }
      try {
        this.dpiServices = await listWinDivertServices();
      } catch {
        this.dpiServices = [];
      }
    }
    this.dpiSources = detectDpiConflict({
      logs: this.singBox.getLogs(),
      processes: this.dpiProcesses,
      services: this.dpiServices,
    });
  }

  private destroyAgents(): void {
    for (const agent of this.agentCache.values()) {
      try {
        agent.destroy();
      } catch {
        // разрушенный агент не должен ронять apply
      }
    }
    this.agentCache.clear();
  }

  private async clearHostResolverCaches(): Promise<void> {
    const sessions: Array<Electron.Session | undefined> = [session.defaultSession];
    try {
      sessions.push(session.fromPartition('persist:soundcloud'));
    } catch {
      sessions.push(undefined);
    }
    await Promise.all(
      sessions.map(async (ses) => {
        try {
          await ses?.clearHostResolverCache();
        } catch {
          // best-effort сброс кэша резолвера: сбой очистки не должен ломать apply
        }
      })
    );
  }

  /** Полный сброс сетевых кэшей: агенты, DNS-fallback, кэш host-резолвера обеих сессий. */
  async resetNetworkCaches(): Promise<void> {
    this.destroyAgents();
    clearDnsFallbackCache();
    clearProxyServerCache();
    await this.clearHostResolverCaches();
  }

  /** Активный endpoint (для watchdog'а переключения сети ОС). */
  getActiveEndpoint(): string | null {
    return this.activeProxyEndpoint;
  }

  getGeoBypassAgentSync(): Agent | undefined {
    const endpoint = this.geoBypassEndpoint || this.activeProxyEndpoint;
    if (!endpoint) return undefined;
    return this.agentFor(endpoint);
  }

  async ensureGeoBypassAgent(settings: AppSettings): Promise<Agent | undefined> {
    if (this.activeProxyEndpoint) {
      return this.getAgent();
    }

    const candidates = settings.profiles.filter(
      (p) =>
        (p.mode === 'singbox-uri' && Boolean(p.uri?.trim())) ||
        (p.mode === 'proxy' && Boolean(p.proxyUrl?.trim()))
    );
    if (candidates.length === 0) return undefined;

    // Prefer user's last selected proxy profile if valid
    const preferredId = settings.ui?.lastProxyProfileId;
    const chosen =
      candidates.find((p) => p.id === preferredId) ||
      candidates.find((p) => p.mode === 'singbox-uri') ||
      candidates[0];

    const sig = `${chosen.id}:${chosen.mode}:${chosen.uri}:${chosen.proxyUrl}:${chosen.tlsFragment}:${chosen.recordFragment}:${chosen.disableMultiplex}:${chosen.disableTcpFastOpen}:${chosen.utlsFingerprint}`;
    if (this.geoBypassEndpoint && this.geoBypassProfileSig === sig) {
      return this.getGeoBypassAgentSync();
    }

    if (this.geoBypassInitPromise) {
      return this.geoBypassInitPromise;
    }

    this.geoBypassInitPromise = (async () => {
      try {
        await this.auxSingBox.stop();
        this.geoBypassEndpoint = null;

        if (chosen.mode === 'proxy') {
          const parsed = new URL(chosen.proxyUrl.trim());
          if (parsed.protocol === 'socks5:' || parsed.protocol === 'socks:') {
            parsed.protocol = 'socks5h:';
          }
          this.geoBypassEndpoint = parsed.toString();
          this.geoBypassProfileSig = sig;
          return this.getGeoBypassAgentSync();
        }

        const auxPort = (chosen.localPort || 17890) + 17;
        const started = await this.auxSingBox.start(chosen.uri, auxPort, singBoxOptionsForProfile(chosen));
        this.geoBypassEndpoint = started.endpoint;
        this.geoBypassProfileSig = sig;
        return this.getGeoBypassAgentSync();
      } catch {
        this.geoBypassEndpoint = null;
        this.geoBypassProfileSig = null;
        return undefined;
      } finally {
        this.geoBypassInitPromise = null;
      }
    })();

    return this.geoBypassInitPromise;
  }

  private async applyElectronSessionProxy(proxyUrl: string | null): Promise<void> {
    const sessions = [session.defaultSession, session.fromPartition('persist:soundcloud')];
    // После смены правил прокси рвём висящие соединения: иначе запросы, начатые
    // до готовности туннеля (окно создано раньше подключения сети), остаются
    // мёртвыми сокетами и мешают повторным загрузкам. closeAllConnections может
    // отсутствовать у моков в тестах — вызываем безусловно-безопасно.
    const closeStaleConnections = () => {
      sessions.forEach((ses) => {
        try {
          ses.closeAllConnections?.();
        } catch {
          // Сессия уже закрыта — не критично.
        }
      });
    };

    if (!proxyUrl) {
      this.activeCredentials = null;
      await Promise.all(
        sessions.map((ses) =>
          ses.setProxy({
            mode: 'direct',
          })
        )
      );
      closeStaleConnections();
      return;
    }

    const parsed = new URL(proxyUrl);
    if (parsed.username || parsed.password) {
      this.activeCredentials = {
        username: decodeURIComponent(parsed.username),
        password: decodeURIComponent(parsed.password),
      };
    } else {
      this.activeCredentials = null;
    }

    const proto = parsed.protocol.startsWith('socks') ? 'socks5' : parsed.protocol.replace(':', '');
    const port = parsed.port || (proto === 'socks5' ? '1080' : proto === 'https' ? '443' : '80');
    const proxyRules = `${proto}://${parsed.hostname}:${port}`;

    await Promise.all(
      sessions.map((ses) =>
        ses.setProxy({
          mode: 'fixed_servers',
          proxyRules,
          proxyBypassRules: '<local>',
        })
      )
    );
    closeStaleConnections();
  }

  private async checkTunnel(
    subject: NetworkProbeSubject = 'proxy',
    timeoutMs: number = TUNNEL_CHECK_TIMEOUT_MS,
  ): Promise<void> {
    // An open local SOCKS port is not proof that its upstream works.
    // Свежий не-keepAlive агент: пул переживающих сокеты keepAlive-агента не маскирует мёртвый туннель.
    const endpoint = this.activeProxyEndpoint;
    const probeAgent = endpoint
      ? endpoint.startsWith('socks')
        ? new SocksProxyAgent(endpoint, { keepAlive: false })
        : new HttpsProxyAgent(endpoint, { keepAlive: false })
      : undefined;
    let response: { status: number } | undefined;
    try {
      response = await httpRequest('https://soundcloud.com/imprint', {
        agent: probeAgent,
        timeoutMs,
      });
    } catch (error) {
      throw new TunnelCheckError(classifyNetworkProbeFailure(subject, { error }), networkErrorCode(error));
    } finally {
      try {
        probeAgent?.destroy();
      } catch {
        // агент одноразовый — разрушение недошедшей проверки не должно маскировать исход
      }
    }
    if (response.status >= 400 && response.status !== 404) {
      // 404 считаем успехом: /imprint не критичен, важно, что SoundCloud отвечает; 401/403/5xx — проблема.
      throw new TunnelCheckError(classifyNetworkProbeFailure(subject, { status: response.status }));
    }
  }

  /**
   * Проверка туннеля с ретраями: 3 попытки с backoff 400/800/1600 мс,
   * повторяем ТОЛЬКО проверку (не пересоздаём sing-box). Перезапуск возможен, только
   * если beforeAttempt-слой видит, что процесс мёртв или порт пропал.
   * Возвращает номер попытки, которой удалось подключиться.
   */
  private async checkTunnelWithRetry(
    subject: NetworkProbeSubject,
    beforeAttempt?: (attempt: number) => Promise<void>,
  ): Promise<number> {
    let lastError: Error | undefined;
    let lastCode: string | undefined;
    for (let attempt = 1; attempt <= TUNNEL_CHECK_ATTEMPTS; attempt += 1) {
      if (attempt > 1) {
        await sleep(tunnelRetryDelayMs(attempt - 1));
        if (beforeAttempt) {
          try {
            await beforeAttempt(attempt);
          } catch (error) {
            lastError = error instanceof Error ? error : new Error(String(error));
            lastCode = networkErrorCode(error);
          }
        }
      }
      const transitional =
        isTransitionalNetworkCode(lastCode) &&
        Date.now() - this.applyStartedAt < TRANSITIONAL_WINDOW_MS;
      this.status = {
        ...this.status,
        state: 'connecting',
        attempt,
        phase:
          attempt === 1
            ? t('network.phase.checking')
            : transitional
              ? t('network.phase.switching', { attempt })
              : t('network.phase.retrying', { attempt }),
      };
      this.emitStatus();
      try {
        await this.checkTunnel(subject, TUNNEL_CHECK_TIMEOUT_MS);
        if (attempt > 1) {
          logStartup(`Network tunnel connected after retry (attempt ${attempt} of ${TUNNEL_CHECK_ATTEMPTS})`);
        }
        return attempt;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        lastCode =
          error && typeof error === 'object' && 'code' in error
            ? String((error as { code?: unknown }).code ?? '')
            : networkErrorCode(error);
        if (attempt === TUNNEL_CHECK_ATTEMPTS) break;
      }
    }
    throw lastError ?? new Error('Tunnel check failed');
  }

  applySettings(settings: AppSettings): Promise<ConnectionStatus> {
    const run = this.applyChain.then(() => this.applySettingsInternal(settings));
    // Цепочка не должна разрываться из-за отвержения одного apply.
    this.applyChain = run.catch(() => undefined);
    return run;
  }

  /**
   * Ждёт завершения последнего applySettings. После этого сессионный прокси
   * (включая persist:soundcloud и его учётные данные) уже применён, и можно
   * открывать окно входа SoundCloud.
   */
  whenSettingsApplied(): Promise<void> {
    return this.applyChain.then(() => undefined);
  }

  private async applySettingsInternal(settings: AppSettings): Promise<ConnectionStatus> {
    const profile: ProxyProfile | undefined =
      settings.profiles.find((p) => p.id === settings.activeProfileId) || settings.profiles[0];

    const bin = findSingBoxBinary();
    this.applyStartedAt = Date.now();
    this.status = {
      ...this.status,
      state: 'connecting',
      activeMode: profile?.mode || 'direct',
      activeProfileName: profile?.name || t('network.defaultProfileName'),
      singBoxAvailable: bin.found,
      singBoxPath: bin.path,
      singBoxVersion: bin.version,
      lastError: undefined,
      phase: t('network.phase.applying'),
      attempt: undefined,
    };
    this.emitStatus();

    // (1) Каждый apply начинается с чистых соединений: агенты, DNS-fallback, кэш резолвера обеих сессий.
    this.destroyAgents();
    clearDnsFallbackCache();
    await this.clearHostResolverCaches();

    try {
      await this.singBox.stop();
      await this.auxSingBox.stop();
      this.geoBypassEndpoint = null;
      this.geoBypassProfileSig = null;
      this.activeProxyEndpoint = null;

      if (!profile || profile.mode === 'direct') {
        this.activeProxyEndpoint = null;
        await this.applyElectronSessionProxy(null);
        this.status = {
          ...this.status,
          state: 'connected',
          activeMode: 'direct',
          localEndpoint: undefined,
          lastError: undefined,
          phase: undefined,
          attempt: undefined,
        };
        this.emitStatus();
        return this.getStatus();
      }

      if (profile.mode === 'proxy') {
        const raw = profile.proxyUrl.trim();
        if (!raw) {
          throw new Error(t('network.error.noProxyAddress'));
        }
        const parsed = new URL(raw);
        if (parsed.protocol === 'socks5:' || parsed.protocol === 'socks:') {
          parsed.protocol = 'socks5h:';
        }
        const endpoint = parsed.toString();
        this.activeProxyEndpoint = endpoint;
        await this.applyElectronSessionProxy(endpoint);
        const attemptUsed = await this.checkTunnelWithRetry('proxy');
        this.status = {
          ...this.status,
          state: 'connected',
          activeMode: 'proxy',
          localEndpoint: `${parsed.protocol.replace(':', '')}://${parsed.hostname}:${parsed.port}`,
          lastError: undefined,
          phase: undefined,
          attempt: attemptUsed > 1 ? attemptUsed : undefined,
        };
        this.emitStatus();
        return this.getStatus();
      }

      // singbox-uri mode (VLESS / Shadowsocks / Trojan)
      if (!profile.uri.trim()) {
        throw new Error(t('network.error.pasteProviderLinkSettings'));
      }

      const started = await this.singBox.start(profile.uri, profile.localPort || 17890, singBoxOptionsForProfile(profile));
      this.activeProxyEndpoint = started.endpoint;
      await this.applyElectronSessionProxy(started.endpoint);
      // (3) Ретраим ТОЛЬКО проверку туннеля; полный перезапуск sing-box — если процесс мёртв или порт пропал.
      const attemptUsed = await this.checkTunnelWithRetry('proxy', async () => {
        const localPort = profile.localPort || 17890;
        const processAlive = this.singBox.getActivePort() !== null;
        const portAlive = processAlive && (await waitForTcpPort('127.0.0.1', localPort, 700));
        if (!processAlive || !portAlive) {
          const restarted = await this.singBox.start(profile.uri, localPort, singBoxOptionsForProfile(profile));
          this.activeProxyEndpoint = restarted.endpoint;
          await this.applyElectronSessionProxy(restarted.endpoint);
          logStartup('sing-box restarted during tunnel retry: process exited or local port is gone');
          return;
        }
        logStartup('Tunnel check retry without sing-box restart: process and local port are alive');
      });
      this.consecutiveHandshakeFailures = 0;
      await this.refreshDpiConflict();
      this.status = {
        ...this.status,
        state: 'connected',
        activeMode: 'singbox-uri',
        localEndpoint: `127.0.0.1:${profile.localPort || 17890}`,
        singBoxAvailable: true,
        singBoxPath: started.binaryPath,
        singBoxVersion: started.version,
        lastError: undefined,
        phase: undefined,
        attempt: attemptUsed > 1 ? attemptUsed : undefined,
      };
      this.emitStatus();
      return this.getStatus();
    } catch (err) {
      if (profile?.mode === 'singbox-uri' && isRealityHandshakeFailureLog(this.singBox.getLogs())) {
        this.consecutiveHandshakeFailures += 1;
      }
      await this.refreshDpiConflict();
      // Fail closed: a failed proxy must not silently expose requests via a direct route.
      this.activeProxyEndpoint = this.activeProxyEndpoint || 'socks5h://127.0.0.1:1';
      await this.applyElectronSessionProxy(this.activeProxyEndpoint).catch(() => undefined);
      this.status = {
        ...this.status,
        state: 'error',
        lastError: explainProxyError(err),
        phase: undefined,
        attempt: undefined,
      };
      this.emitStatus();
      return this.getStatus();
    }
  }

  async runDiagnostics(checkClientIdFn?: () => Promise<boolean>): Promise<NetworkDiagnostics> {
    const startedAt = Date.now();

    // Локальная DNS-проверка адреса soundcloud.com с таймаутом 3 с.
    // При активном прокси локальный DNS не обязателен — fail там трактуем как «нет данных» (см. deriveDiagnosisRows).
    let dnsReachable: boolean | undefined;
    try {
      dnsReachable = await Promise.race([
        dnsPromises.lookup('soundcloud.com').then((r) => Boolean(r?.address)),
        new Promise<boolean>((resolve) => { setTimeout(() => resolve(false), 3000); }),
      ]);
    } catch {
      dnsReachable = false;
    }

    // Отдельная проверка: резолвится ли адрес самого сервера прокси.
    // Порт может быть зелёным, а туннель мёртв именно из-за этого (см. serverResolve).
    let proxyDnsReachable: boolean | undefined;
    let proxyDnsResolver: string | undefined;
    let proxyDnsHost: string | undefined;
    let proxyDnsError: string | undefined;
    const serverHost = this.singBox.getServerHost();
    if (serverHost) {
      proxyDnsHost = serverHost;
      if (net.isIP(serverHost)) {
        proxyDnsReachable = true;
      } else {
        const resolution = await resolveProxyServer(serverHost);
        proxyDnsReachable = Boolean(resolution);
        proxyDnsResolver = resolution?.resolver;
        if (!resolution) {
          proxyDnsError = t('network.error.proxyServerDnsUnresolved', { host: serverHost });
        }
      }
    }

    let proxyReachable = false;

    if (!this.activeProxyEndpoint) {
      proxyReachable = true;
    } else {
      try {
        const parsed = new URL(this.activeProxyEndpoint);
        const port = Number(parsed.port || 1080);
        proxyReachable = await waitForTcpPort(parsed.hostname, port, 2000);
      } catch {
        proxyReachable = false;
      }
    }

    const agent = this.getAgent();
    let webReachable = false;
    let apiReachable = false;
    let cdnReachable = false;
    let clientIdValid = false;
    let latencyMs: number | undefined;
    let error: string | undefined;
    let failureReason: NetworkFailureReason | undefined;

    if (proxyReachable) {
      try {
        const t0 = Date.now();
        const webRes = await httpRequest('https://soundcloud.com/', {
          method: 'HEAD',
          agent,
          timeoutMs: 9000,
        });
        latencyMs = Date.now() - t0;
        webReachable = webRes.status >= 200 && webRes.status < 400;
        if (webRes.status >= 400 && webRes.status !== 404 && !error) {
          error = classifyNetworkProbeFailure(this.activeProxyEndpoint ? 'proxy' : 'direct', { status: webRes.status });
          failureReason = classifyNetworkProbeFailureCode({ status: webRes.status });
        }
      } catch (err) {
        error = classifyNetworkProbeFailure(this.activeProxyEndpoint ? 'proxy' : 'direct', { error: err });
        failureReason = classifyNetworkProbeFailureCode({ error: err });
      }

      try {
        if (checkClientIdFn) {
          clientIdValid = await checkClientIdFn();
          apiReachable = clientIdValid;
        } else {
          const apiRes = await httpRequest('https://api-v2.soundcloud.com/', {
            method: 'HEAD',
            agent,
            timeoutMs: 9000,
          });
          apiReachable = apiRes.status > 0 && apiRes.status < 500;
          if (apiRes.status >= 500 && !error) {
            error = classifyNetworkProbeFailure(this.activeProxyEndpoint ? 'proxy' : 'direct', { status: apiRes.status });
            failureReason = classifyNetworkProbeFailureCode({ status: apiRes.status });
          }
        }
      } catch (err) {
        if (!error) {
          error = classifyNetworkProbeFailure(this.activeProxyEndpoint ? 'proxy' : 'direct', { error: err });
          failureReason = classifyNetworkProbeFailureCode({ error: err });
        }
      }

      try {
        // SoundCloud отдаёт медиа с нового CDN (*.soundcloud.cloud). Пробим sndcdn
        // и новый CDN: достаточно, чтобы ответил хотя бы один (иначе диагностика
        // начнёт краснеть после полного переезда SoundCloud).
        const probeHead = (url: string) =>
          httpRequest(url, { method: 'HEAD', agent, timeoutMs: 9000 })
            .then((res) => res.status > 0 && res.status < 500)
            .catch(() => false);
        const [sndcdnOk, cloudOk] = await Promise.all([
          probeHead('https://i1.sndcdn.com/avatars-000000000000-000000-large.jpg'),
          probeHead('https://playback.media-streaming.soundcloud.cloud/'),
        ]);
        cdnReachable = sndcdnOk || cloudOk;
        if (!cdnReachable) {
          if (!error) {
            error = classifyNetworkProbeFailure(this.activeProxyEndpoint ? 'proxy' : 'direct', { status: 0 });
            failureReason = classifyNetworkProbeFailureCode({ status: 0 });
          }
        }
      } catch (err) {
        if (!error) {
          error = classifyNetworkProbeFailure(this.activeProxyEndpoint ? 'proxy' : 'direct', { error: err });
          failureReason = classifyNetworkProbeFailureCode({ error: err });
        }
      }
    } else {
      // Порт недоступен: если причина — DNS сервера, показываем именно её.
      error = proxyDnsError ?? t('network.localProxyPortUnavailable');
      failureReason = proxyDnsError ? 'dns' : 'proxy-refused';
    }

    if (error) error = explainProxyError(error);
    await this.refreshDpiConflict();

    const diagnostics: NetworkDiagnostics = {
      proxyReachable,
      webReachable,
      apiReachable,
      cdnReachable,
      dnsReachable,
      proxyDnsReachable,
      proxyDnsResolver,
      proxyDnsHost,
      latencyMs,
      failureReason,
      clientIdValid,
      error,
      checkedAt: startedAt,
    };

    this.status = {
      ...this.status,
      diagnostics,
    };
    this.emitStatus();
    return diagnostics;
  }

  async shutdown(): Promise<void> {
    for (const agent of this.agentCache.values()) agent.destroy();
    this.agentCache.clear();
    await this.singBox.stop();
    await this.auxSingBox.stop();
  }
}
