/**
 * Watchdog переключения сети ОС.
 *
 * Что делает:
 *  - слушает сигналы online/offline от рендерера (IPC) и сам опрашивает net.isOnline()
 *    раз в POLL_INTERVAL_MS, пока соединение НЕ установлено (connected);
 *  - на каждый сигнал сбрасывает сетевые кэши (агенты, DNS-fallback, host-resolver);
 *  - выполняет «лёгкую» проверку: TCP до прокси (или SoundCloud:443) с таймаутом 3 с + HEAD 3 с;
 *  - proxy включён и лёгкая проверка падает ДВА раза подряд → ОДИН повторный apply через 1 с.
 *    Маршрут никогда не подменяется на direct — применяются только текущие настройки.
 */
import { net } from 'electron';
import { httpRequest } from './httpClient';
import { waitForTcpPort } from './singboxManager';
import { logStartup } from '../startupLog';
import type { ProxyManager } from './proxyManager';

const POLL_INTERVAL_MS = 12_000; // 10–15 с, только пока не connected
const LIGHT_CHECK_TIMEOUT_MS = 3_000;
const REAPPLY_DELAY_MS = 1_000;
const REAPPLY_COOLDOWN_MS = 60_000;

export interface NetworkMonitorOptions {
  proxyManager: ProxyManager;
  /** Текущие настройки (перечитываются перед повторным apply — никаких самовольных переключений на direct). */
  getSettings: () => { autoConnectProxy?: boolean; activeProfileId?: string; profiles?: Array<{ id: string; mode: string }> };
}

export class NetworkMonitor {
  private interval: ReturnType<typeof setInterval> | null = null;
  private reapplyTimer: ReturnType<typeof setTimeout> | null = null;
  private consecutiveLightCheckFailures = 0;
  private reapplying = false;
  private lastReapplyAt = 0;
  private lightCheckInFlight = false;

  constructor(private readonly opts: NetworkMonitorOptions) {}

  start(): void {
    if (this.interval) return;
    this.interval = setInterval(() => {
      void this.poll();
    }, POLL_INTERVAL_MS);
    this.interval.unref?.();
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    if (this.reapplyTimer) clearTimeout(this.reapplyTimer);
    this.reapplyTimer = null;
  }

  /** IPC от рендерера: window online/offline. */
  handleOsNetworkChange(online: boolean): void {
    logStartup(`OS network change detected (${online ? 'online' : 'offline'})`);
    void this.onNetworkSignal();
  }

  private proxyEnabled(): boolean {
    const settings = this.opts.getSettings();
    if (!settings.autoConnectProxy) return false;
    const active = (settings.profiles || []).find((p) => p.id === settings.activeProfileId);
    return active ? active.mode !== 'direct' : true;
  }

  private isConnected(): boolean {
    return this.opts.proxyManager.getStatus().state === 'connected';
  }

  private lastOnline: boolean | null = null;

  private async poll(): Promise<void> {
    if (this.isConnected()) {
      // Пока соединение стабильно — не опрашиваем; счётчик сбоев обнуляем.
      this.consecutiveLightCheckFailures = 0;
      this.lastOnline = net.isOnline();
      return;
    }
    const online = net.isOnline();
    if (this.lastOnline !== online) {
      logStartup(`OS network state changed (${this.lastOnline === null ? 'initial' : this.lastOnline ? 'online' : 'offline'} -> ${online ? 'online' : 'offline'})`);
      this.lastOnline = online;
    }
    await this.onNetworkSignal();
  }

  private async onNetworkSignal(): Promise<void> {
    if (this.lightCheckInFlight || this.reapplying) return;
    this.lightCheckInFlight = true;
    try {
      // (6) Любое переключение сети ОС обнуляет кэши соединений и DNS.
      await this.opts.proxyManager.resetNetworkCaches();
      const ok = await this.lightCheck();
      if (ok) {
        if (this.consecutiveLightCheckFailures > 0) {
          logStartup('Network light check recovered');
        }
        this.consecutiveLightCheckFailures = 0;
        return;
      }
      this.consecutiveLightCheckFailures += 1;
      logStartup(`Network light check failed (${this.consecutiveLightCheckFailures} in a row)`);
      // Proxy включён + две неудачи подряд → один повторный apply через 1 с (никогда direct).
      if (
        this.proxyEnabled() &&
        this.consecutiveLightCheckFailures >= 2 &&
        !this.reapplyTimer &&
        !this.reapplying &&
        Date.now() - this.lastReapplyAt > REAPPLY_COOLDOWN_MS
      ) {
        this.reapplyTimer = setTimeout(() => {
          this.reapplyTimer = null;
          void this.reapply();
        }, REAPPLY_DELAY_MS);
        this.reapplyTimer.unref?.();
      }
    } catch (error) {
      logStartup('Network watchdog signal failed', error);
    } finally {
      this.lightCheckInFlight = false;
    }
  }

  private async reapply(): Promise<void> {
    if (this.reapplying) return;
    this.reapplying = true;
    this.lastReapplyAt = Date.now();
    try {
      logStartup('Network watchdog: re-applying current proxy settings after 2 consecutive light-check failures');
      // Только текущие настройки; маршрут никогда не подменяется на direct.
      const settings = this.opts.getSettings() as Parameters<ProxyManager['applySettings']>[0];
      await this.opts.proxyManager.applySettings(settings);
      this.consecutiveLightCheckFailures = 0;
    } catch (error) {
      logStartup('Network watchdog re-apply failed', error);
    } finally {
      this.reapplying = false;
    }
  }

  /** Лёгкая проверка: TCP 3 с + HEAD 3 с. Возвращает true, если сеть жива. */
  private async lightCheck(): Promise<boolean> {
    const endpoint = this.opts.proxyManager.getActiveEndpoint();
    let tcpOk = false;
    try {
      if (endpoint) {
        const parsed = new URL(endpoint);
        const host = parsed.hostname;
        const port = Number(parsed.port || (parsed.protocol.startsWith('socks') ? 1080 : 443));
        tcpOk = await waitForTcpPort(host, port, LIGHT_CHECK_TIMEOUT_MS);
      } else {
        tcpOk = await waitForTcpPort('soundcloud.com', 443, LIGHT_CHECK_TIMEOUT_MS);
      }
    } catch {
      tcpOk = false;
    }
    if (!tcpOk) return false;
    try {
      const agent = endpoint ? this.opts.proxyManager.getAgent() : undefined;
      const res = await httpRequest('https://soundcloud.com/', {
        method: 'HEAD',
        agent,
        timeoutMs: LIGHT_CHECK_TIMEOUT_MS,
      });
      return res.status > 0 && res.status < 500;
    } catch {
      return false;
    }
  }
}
