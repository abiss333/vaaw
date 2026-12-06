import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { randomBytes, randomInt } from 'node:crypto';
import { execFile } from 'node:child_process';
import { CHROME_EXTENSION_ID, type ChromeBridgeStatus } from '../../shared/chromeBridge';
import type { ScAuthState, ScUser } from '../../shared/types';
import { challenge, digest, matchesSignature, MAX_BRIDGE_MESSAGE, validToken } from './protocol';

type LinkState = { linkHash?: string; userId?: number; lastSync?: number; installed?: boolean };
type Dependencies = {
  root: string; resources: string;
  prepare: () => Promise<void>;
  getUser: () => ScUser | null;
  getToken: () => string | null;
  validate: (token: string) => Promise<ScUser>;
  adopt: (token: string, active: () => boolean) => Promise<ScAuthState>;
  changed?: (status: ChromeBridgeStatus) => void;
};
export class ChromeBridge {
  private state: LinkState = {};
  private server: net.Server | null = null;
  private sockets = new Set<net.Socket>();
  private secret = '';
  private bootId = randomBytes(12).toString('hex');
  private generation = 0;
  private pairing: { code: string; expires: number; attempts: number } | null = null;
  private pending: { token: string; user: ScUser; expires: number } | null = null;
  private message = 'Chrome-помощник ещё не подключён';
  private sync: Promise<object> | null = null;
  private acceptedToken: string | null = null;
  readonly pipeName: string;
  constructor(private deps: Dependencies) {
    this.pipeName = `WaveCloud.ChromeBridge.${digest(deps.root.toLowerCase()).slice(0, 20)}`;
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(deps.root, 'link.json'), 'utf8')) as LinkState;
      if (saved.linkHash && !/^[a-f0-9]{64}$/.test(saved.linkHash)) throw new Error();
      this.state = saved;
      this.secret = fs.readFileSync(path.join(deps.root, 'bridge.key'), 'utf8').trim();
      if (!/^[a-f0-9]{64}$/.test(this.secret)) throw new Error();
      this.message = this.state.linkHash ? 'Ожидаем Chrome. Автоподхват — до одной минуты после запуска.' : this.message;
    } catch { this.state = {}; this.secret = ''; }
  }
  getStatus(): ChromeBridgeStatus {
    if (this.pending && this.pending.expires < Date.now()) this.pending = null;
    return {
      installed: Boolean(this.state.installed && fs.existsSync(path.join(this.deps.root, 'WaveCloudChromeHost.exe'))),
      paired: Boolean(this.state.linkHash), extensionId: CHROME_EXTENSION_ID,
      extensionPath: path.join(this.deps.root, 'extension'), lastSync: this.state.lastSync || null,
      message: this.message,
      ...(this.pairing && this.pairing.expires > Date.now() ? { pairingCode: this.pairing.code, expiresAt: this.pairing.expires } : {}),
      ...(this.pending ? { pendingAccount: { id: this.pending.user.id, username: this.pending.user.username } } : {}),
      experimentalRenewalEnabled: false,
    };
  }
  private notify(message?: string) { if (message) this.message = message; this.deps.changed?.(this.getStatus()); }
  private save() { fs.mkdirSync(this.deps.root, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(this.deps.root, 'link.json'), JSON.stringify(this.state), { mode: 0o600 }); }

  async install(): Promise<ChromeBridgeStatus> {
    if (process.platform !== 'win32') throw new Error('Chrome-помощник устанавливается в приложении Windows');
    this.stop();
    fs.mkdirSync(this.deps.root, { recursive: true, mode: 0o700 });
    for (const name of ['NativeHost.cs', 'Install.ps1', 'Uninstall.ps1']) fs.copyFileSync(path.join(this.deps.resources, 'chrome-bridge', name), path.join(this.deps.root, name));
    fs.cpSync(path.join(this.deps.resources, 'chrome-extension'), path.join(this.deps.root, 'extension'), { recursive: true });
    if (!this.secret) this.secret = randomBytes(32).toString('hex');
    fs.writeFileSync(path.join(this.deps.root, 'bridge.key'), this.secret, { mode: 0o600 });
    fs.writeFileSync(path.join(this.deps.root, 'native-config.json'), JSON.stringify({ extensionId: CHROME_EXTENSION_ID, pipeName: this.pipeName }), { mode: 0o600 });
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    await new Promise<void>((resolve, reject) => execFile(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(this.deps.root, 'Install.ps1'), '-Target', this.deps.root, '-ExtensionId', CHROME_EXTENSION_ID], { windowsHide: true, timeout: 60000 }, error => error ? reject(new Error('Не удалось зарегистрировать Chrome-помощник. Требуется Windows PowerShell 5.1 и .NET Framework. Политика организации может запрещать Native Messaging.')) : resolve()));
    this.state.installed = true; this.save(); this.start();
    return this.beginPairing();
  }
  beginPairing(): ChromeBridgeStatus {
    this.pairing = { code: String(randomInt(0, 100000000)).padStart(8, '0'), expires: Date.now() + 180000, attempts: 0 };
    this.notify('Введите этот одноразовый код в расширении Chrome. Код действует 3 минуты.');
    return this.getStatus();
  }
  disconnect(): ChromeBridgeStatus {
    this.generation++; this.pending = null; this.acceptedToken = null; this.pairing = null;
    this.state = { installed: this.state.installed }; this.save();
    this.notify('Chrome отключён. Новые токены приниматься не будут.');
    return this.getStatus();
  }
  async confirmAccount(): Promise<ChromeBridgeStatus> {
    const pending = this.pending;
    if (!pending || pending.expires < Date.now()) throw new Error('Подтверждение истекло. Отправьте сессию из Chrome ещё раз.');
    const generation = this.generation;
    await this.deps.prepare();
    const result = await this.deps.adopt(pending.token, () => generation === this.generation && this.pending === pending);
    if (generation !== this.generation || !this.state.linkHash) throw new Error('Связь с Chrome отключена');
    if (!result.isAuthenticated || result.user?.id !== pending.user.id) throw new Error('Подключение аккаунта не подтверждено');
    this.state.userId = result.user.id; this.state.lastSync = Date.now(); this.acceptedToken = pending.token; this.pending = null;
    this.save(); this.notify('Аккаунт из Chrome подключён после вашего подтверждения.');
    return this.getStatus();
  }

  async handleMessage(value: unknown): Promise<object> {
    if (!value || typeof value !== 'object') return { ok: false, code: 'invalid_request' };
    const request = value as { action?: string; code?: string; linkKey?: string; token?: unknown };
    if (request.action === 'pair') {
      const pairing = this.pairing;
      if (!pairing || pairing.expires < Date.now() || ++pairing.attempts > 5 || typeof request.code !== 'string' || digest(request.code) !== digest(pairing.code)) return { ok: false, code: 'pairing_denied' };
      const linkKey = randomBytes(32).toString('hex');
      this.generation++; this.pending = null; this.acceptedToken = null;
      this.state.linkHash = digest(linkKey); this.state.userId = this.deps.getUser()?.id;
      this.pairing = null; this.save(); this.notify('Chrome связан. Ожидаем проверку сессии SoundCloud.');
      return { ok: true, linkKey, bootId: this.bootId };
    }
    if (!this.state.linkHash || typeof request.linkKey !== 'string' || request.linkKey.length > 128 || digest(request.linkKey) !== this.state.linkHash) return { ok: false, code: 'not_paired' };
    if (request.action === 'status') return { ok: true, bootId: this.bootId, needsToken: !this.acceptedToken || this.deps.getToken() !== this.acceptedToken, experimentalRenewalEnabled: false };
    if (request.action === 'unpair') { this.disconnect(); return { ok: true }; }
    if (request.action === 'cookie_missing') { this.notify('В Chrome нет сессии SoundCloud. Войдите на сайте; сохранённый аккаунт WaveCloud не удалён.'); return { ok: true }; }
    if (request.action !== 'sync' || !validToken(request.token)) return { ok: false, code: 'invalid_request' };
    // Never accept a second token concurrently. The helper retries after the
    // current validation rather than racing two browser profiles/accounts.
    if (this.sync) return { ok: false, code: 'busy' };
    const token = request.token;
    const generation = this.generation;
    this.sync = (async () => {
      await this.deps.prepare();
      const user = await this.deps.validate(token);
      if (!Number.isSafeInteger(user.id) || user.id <= 0 || typeof user.username !== 'string') throw new Error('Invalid account');
      if (generation !== this.generation) return { ok: false, code: 'not_paired' };
      const expected = this.deps.getUser()?.id ?? this.state.userId;
      if (expected && user.id !== expected) {
        this.pending = { token, user, expires: Date.now() + 300000 };
        this.notify('В Chrome открыт другой аккаунт. Подтвердите переключение здесь, в WaveCloud.');
        return { ok: false, code: 'account_confirmation_required' };
      }
      if (token !== this.acceptedToken || token !== this.deps.getToken()) {
        const adopted = await this.deps.adopt(token, () => generation === this.generation);
        if (!adopted.isAuthenticated || adopted.user?.id !== user.id) throw new Error('Account adoption not confirmed');
      }
      if (generation !== this.generation) return { ok: false, code: 'not_paired' };
      this.acceptedToken = token; this.state.userId = user.id; this.state.lastSync = Date.now(); this.pending = null;
      this.save(); this.notify(`Сессия Chrome проверена: ${user.username}`);
      return { ok: true, bootId: this.bootId, username: user.username };
    })().catch(() => { if (generation !== this.generation) return { ok: false, code: 'not_paired' }; this.notify('Не удалось проверить сессию Chrome. Проверьте подключение или вход в SoundCloud.'); return { ok: false, code: 'validation_failed' }; }).finally(() => { this.sync = null; });
    return this.sync;
  }

  start(): void {
    if (process.platform !== 'win32' || this.server || !this.secret || !this.state.installed) return;
    this.server = net.createServer(socket => {
      if (this.sockets.size >= 8) { socket.destroy(); return; }
      this.sockets.add(socket); socket.on('close', () => this.sockets.delete(socket)); socket.on('error', () => undefined);
      const hello = challenge(this.secret); socket.setTimeout(3000, () => socket.destroy());
      socket.write(JSON.stringify(hello) + '\n'); let buffer = ''; let consumed = false;
      socket.on('data', chunk => {
        if (consumed) return;
        buffer += chunk.toString('utf8');
        if (Buffer.byteLength(buffer) > MAX_BRIDGE_MESSAGE) { socket.destroy(); return; }
        if (!buffer.includes('\n')) return;
        consumed = true;
        try {
          const envelope = JSON.parse(buffer.slice(0, buffer.indexOf('\n'))) as { payload: string; mac: string };
          if (typeof envelope.payload !== 'string' || !matchesSignature(this.secret, `client\n${hello.nonce}\n${envelope.payload}`, envelope.mac)) { socket.destroy(); return; }
          socket.setTimeout(95000);
          void this.handleMessage(JSON.parse(envelope.payload)).then(result => { if (!socket.destroyed) socket.end(JSON.stringify(result) + '\n'); }).catch(() => { if (!socket.destroyed) socket.end('{"ok":false,"code":"bridge_error"}\n'); });
        } catch { socket.destroy(); }
      });
    });
    this.server.on('error', () => { this.notify('Локальный канал Chrome недоступен. Перезапустите WaveCloud.'); this.server?.close(); this.server = null; });
    this.server.listen(`\\\\.\\pipe\\${this.pipeName}`);
  }
  stop(): void { this.generation++; this.sockets.forEach(socket => socket.destroy()); this.sockets.clear(); this.server?.close(); this.server = null; }
}
