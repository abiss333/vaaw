import { spawn, execFileSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { app } from 'electron';
import { generateSingBoxConfig, parseSingBoxUri } from '../../shared/proxyParser';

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

export class SingBoxManager {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private configPath: string | null = null;
  private logs: string[] = [];
  private activePort: number | null = null;

  constructor(private instanceId = 'client') {}

  getLogs(): string[] {
    return [...this.logs];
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

  async start(rawUri: string, localPort: number): Promise<{ endpoint: string; binaryPath: string; version?: string }> {
    await this.stop();
    this.logs = [];

    const bin = findSingBoxBinary();
    if (!bin.found || !bin.path) {
      throw new Error(
        'Встроенный модуль подключения не найден. Поместите его в resources/bin/ или запустите scripts/download-sing-box.ps1.'
      );
    }

    const config = generateSingBoxConfig(rawUri, localPort);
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
      throw new Error(`Некорректная конфигурация подключения: ${message}`);
    }

    this.pushLog(`Starting sing-box on 127.0.0.1:${localPort}`);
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
      }
    });
    proc.stderr.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        this.pushLog(line);
        if (line.toLowerCase().includes('fatal')) {
          earlyExitError = line;
        }
      }
    });
    proc.on('error', (error) => {
      earlyExitError = error.message;
      this.pushLog(`sing-box process error: ${error.message}`);
      if (this.proc === proc) { this.proc = null; this.activePort = null; }
    });
    proc.on('exit', (code) => {
      this.pushLog(`sing-box exited with code ${code ?? 'null'}`);
      if (this.proc === proc) {
        this.proc = null;
        this.activePort = null;
      }
    });

    const ready = await waitForTcpPort('127.0.0.1', localPort, 6000);
    if (!ready || !this.proc || earlyExitError) {
      const errMsg = earlyExitError || this.logs.slice(-3).join(' | ') || 'Таймаут запуска встроенного модуля подключения';
      await this.stop();
      throw new Error(`Ошибка встроенного модуля подключения: ${errMsg}`);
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
