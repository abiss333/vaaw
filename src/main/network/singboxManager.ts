import { spawn, execFileSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { app } from 'electron';
import { generateSingBoxConfig, parseSingBoxUri, type SingBoxCompatOptions } from '../../shared/proxyParser';
import { t } from '../../i18n';
import { resolveProxyServer } from './serverResolve';

/** Является ли строка IP-адресом (v4/v6) — таким посредник приложения не нужен. */
function isIpAddress(value: string): boolean {
  return net.isIP(value) !== 0;
}

function getBinaryNames(): string[] {
  return process.platform === 'win32' ? ['sing-box.exe'] : ['sing-box'];
}

export function findSingBoxBinary(): { found: boolean; path?: string; version?: string } {
  const names = getBinaryNames();
  const candidates: string[] = [];
  // В упакованной сборке доверяем только встроенному бинарнику из resources —
  // никакого PATH/cwd: иначе чужой sing-box из окружения выполнится при каждом подключении.
  const isPackaged = app.isPackaged;

  for (const name of names) {
    if (process.resourcesPath) {
      candidates.push(path.join(process.resourcesPath, 'bin', name));
    }
    if (isPackaged) continue;
    candidates.push(path.join(app.getAppPath(), 'resources', 'bin', name));
    candidates.push(path.join(process.cwd(), 'resources', 'bin', name));
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return {
        found: true,
        path: candidate,
        version: readSingBoxVersion(candidate),
      };
    }
  }

  // Fallback to PATH — только в dev-режиме, в упаковке бинарник ищем исключительно в resources.
  if (!isPackaged) {
  for (const name of names) {
    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which';
      const output = execFileSync(cmd, [name], { encoding: 'utf8', timeout: 2000 }).trim();
      const firstLine = output.split(/\r?\n/)[0]?.trim();
      if (firstLine && fs.existsSync(firstLine)) {
        return {
          found: true,
          path: firstLine,
          version: readSingBoxVersion(firstLine),
        };
      }
    } catch {
      // Not in PATH
    }
  }

  }

  return { found: false };
}

const cachedVersions = new Map<string, string>();

function readSingBoxVersion(binPath: string): string | undefined {
  if (cachedVersions.has(binPath)) {
    return cachedVersions.get(binPath);
  }
  try {
    const output = execFileSync(binPath, ['version'], { encoding: 'utf8', timeout: 2000 });
    const match = output.match(/sing-box version\s+([^\s\r\n]+)/i);
    const ver = match?.[1] || output.split(/\r?\n/)[0]?.trim();
    if (ver) cachedVersions.set(binPath, ver);
    return ver;
  } catch {
    return undefined;
  }
}

export function waitForTcpPort(host: string, port: number, timeoutMs = 6000): Promise<boolean> {
  const started = Date.now();
  return new Promise((resolve) => {
    const attempt = () => {
      const socket = net.createConnection({ host, port });
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started >= timeoutMs) {
          resolve(false);
        } else {
          setTimeout(attempt, 180);
        }
      });
    };
    attempt();
  });
}

/** Строка лога sing-box, по которой считаем, что процесс поднялся (warn-уровень часто молчит — тогда ждём TCP). */
export function isSingBoxReadyLine(line: string): boolean {
  const text = String(line || '').trim();
  if (!text) return false;
  return /started|ready/i.test(text) && !/error|fatal|fail/i.test(text);
}

export class SingBoxManager {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private configPath: string | null = null;
  private logs: string[] = [];
  private activePort: number | null = null;
  /** Исходный адрес сервера (домен или IP) последнего успешного старта — для диагностики. */
  private serverHost: string | null = null;
  private readyNotified: { promise: Promise<boolean>; resolve: (value: boolean) => void } | null = null;

  constructor(private instanceId = 'client') {}

  getLogs(): string[] {
    return [...this.logs];
  }

  /** Адрес сервера прокси последнего старта (домен как в URI или IP); null — не запущен. */
  getServerHost(): string | null {
    return this.serverHost;
  }

  getActivePort(): number | null {
    return this.proc && !this.proc.killed ? this.activePort : null;
  }

  private pushLog(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;
    this.logs.push(`[${new Date().toLocaleTimeString()}] ${trimmed}`);
    if (this.logs.length > 120) {
      this.logs.shift();
    }
  }

  async start(rawUri: string, localPort: number, options?: SingBoxCompatOptions): Promise<{ endpoint: string; binaryPath: string; version?: string }> {
    await this.stop();
    this.logs = [];

    const bin = findSingBoxBinary();
    if (!bin.found || !bin.path) {
      throw new Error(t('network.error.builtinModuleMissing'));
    }

    // IP сервера определяет приложение: sing-box не должен зависеть от
    // системного DNS для разрешения имени своего же сервера (при сломанном
    // DNS каждое соединение умирало бы по таймауту ещё до хэндшейка).
    // SNI и Host остаются исходным доменом — их ставит генератор конфига.
    let resolvedServer: string | undefined;
    const parsedForResolve = parseSingBoxUri(rawUri);
    this.serverHost = parsedForResolve.server;
    if (!isIpAddress(parsedForResolve.server)) {
      const resolution = await resolveProxyServer(parsedForResolve.server);
      if (!resolution) {
        // Не запускаем sing-box вслепую: порт поднялся бы, но туннель мёртв.
        throw new Error(t('network.error.proxyServerDnsUnresolved', { host: parsedForResolve.server }));
      }
      resolvedServer = resolution.address;
    }
    const config = generateSingBoxConfig(rawUri, localPort, resolvedServer, options);
    const configDir = path.join(app.getPath('userData'), 'runtime');
    fs.mkdirSync(configDir, { recursive: true });
    this.configPath = path.join(configDir, `sing-box-${this.instanceId}.json`);
    fs.writeFileSync(this.configPath, JSON.stringify(config, null, 2), 'utf8');

    const parsed = parseSingBoxUri(rawUri);
    if ('fp' in parsed && parsed.fp) {
      this.pushLog(`TLS fingerprint for sing-box: ${parsed.fp}`);
    }
    // Reject incompatible configs before claiming that a local port is ready.
    try {
      execFileSync(bin.path, ['check', '-c', this.configPath], {
        encoding: 'utf8', timeout: 8000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      const detail = error as { stderr?: string | Buffer; message?: string };
      const message = String(detail.stderr || detail.message || error).trim();
      this.pushLog(`Config check failed: ${message}`);
      throw new Error(t('network.error.invalidConfig', { message }));
    }

    this.pushLog(`Starting sing-box on 127.0.0.1:${localPort}`);
    // «started»-готовность: ждём строку запуска sing-box до 2 с (важно перед проверкой туннеля).
    this.readyNotified = (() => {
      let resolveFn: (value: boolean) => void = () => undefined;
      const promise = new Promise<boolean>((resolve) => { resolveFn = resolve; });
      return { promise, resolve: resolveFn };
    })();
    const proc = spawn(bin.path, ['run', '-c', this.configPath], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc = proc;
    this.activePort = localPort;

    let earlyExitError: string | null = null;

    proc.stdout.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        this.pushLog(line);
        if (isSingBoxReadyLine(line)) this.readyNotified?.resolve(true);
      }
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        this.pushLog(line);
        if (line.toLowerCase().includes('fatal')) {
          earlyExitError = line;
        }
        if (isSingBoxReadyLine(line)) this.readyNotified?.resolve(true);
      }
    });
    proc.on('error', (error) => {
      earlyExitError = error.message;
      this.pushLog(`sing-box process error: ${error.message}`);
      this.readyNotified?.resolve(false);
      if (this.proc === proc) { this.proc = null; this.activePort = null; }
    });
    proc.on('exit', (code) => {
      this.pushLog(`sing-box exited with code ${code ?? 'null'}`);
      this.readyNotified?.resolve(false);
      if (this.proc === proc) {
        this.proc = null;
        this.activePort = null;
      }
    });

    // Не более 2 с ждём «started» от sing-box (best-effort); TCP-проверка ниже всё равно решает.
    if (this.readyNotified) {
      const notified = this.readyNotified;
      this.readyNotified = null;
      await Promise.race([
        notified.promise,
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2000)),
      ]);
    }

    const ready = await waitForTcpPort('127.0.0.1', localPort, 6000);
    if (!ready || !this.proc || earlyExitError) {
      const errMsg = earlyExitError || this.logs.slice(-3).join(' | ') || t('network.error.startTimeout');
      await this.stop();
      throw new Error(t('network.error.moduleFailed', { message: errMsg }));
    }

    return {
      endpoint: `socks5h://127.0.0.1:${localPort}`,
      binaryPath: bin.path,
      version: bin.version,
    };
  }

  async stop(): Promise<void> {
    const proc = this.proc;
    this.proc = null;
    this.activePort = null;
    this.serverHost = null;

    if (proc && !proc.killed && proc.pid) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          try {
            if (process.platform === 'win32' && proc.pid) {
              execFileSync('taskkill', ['/pid', String(proc.pid), '/t', '/f'], { stdio: 'ignore' });
            } else {
              proc.kill('SIGKILL');
            }
          } catch {
            // Ignore cleanup errors
          }
          resolve();
        }, 1200);

        proc.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
        try {
          proc.kill('SIGTERM');
        } catch {
          clearTimeout(timer);
          resolve();
        }
      });
    }

    if (this.configPath && fs.existsSync(this.configPath)) {
      try {
        fs.unlinkSync(this.configPath);
      } catch {
        // Ignore
      }
    }
  }
}
