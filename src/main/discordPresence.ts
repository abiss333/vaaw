import net from 'node:net';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { t } from '../i18n';

export interface PresenceUpdate { title: string; artist: string; playing: boolean; position: number; duration: number; url?: string; artworkUrl?: string }
/** Local Discord IPC only. No user token, Discord login, or remote server. */
export class DiscordPresence {
  private socket: net.Socket | null = null;
  private ready = false;
  private clientId = '';
  private activity: PresenceUpdate | null = null;
  private status = t('main.discordDisabled');
  private pending = false;
  private lastAttempt = 0;
  getStatus() { return this.status; }
  update(clientId: string, activity: PresenceUpdate | null) {
    const id = clientId.trim();
    if (!/^\d{17,22}$/.test(id)) { this.stop(); this.status = id ? t('main.discordBadAppId') : t('main.discordDisabled'); return; }
    if (this.clientId !== id) { this.stop(); this.clientId = id; }
    this.activity = activity;
    if (this.ready) this.sendActivity();
    else if (!this.pending && Date.now() - this.lastAttempt > 15000) void this.connect();
  }
  private send(op: number, payload: unknown) {
    if (!this.socket || this.socket.destroyed) return;
    const data = Buffer.from(JSON.stringify(payload));
    const header = Buffer.alloc(8); header.writeInt32LE(op, 0); header.writeInt32LE(data.length, 4);
    this.socket.write(Buffer.concat([header, data]));
  }
  private sendActivity() {
    this.send(1, { cmd: 'SET_ACTIVITY', nonce: randomUUID(),
      args: { pid: process.pid, activity: buildPresenceActivity(this.activity) } });
  }
  private async connect() {
    this.pending = true; this.lastAttempt = Date.now();
    const id = this.clientId;
    for (let index = 0; index < 10; index++) {
      if (this.clientId !== id) break;
      const endpoint = process.platform === 'win32' ? `\\\\?\\pipe\\discord-ipc-${index}` : path.join(process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || os.tmpdir(), `discord-ipc-${index}`);
      const socket = net.createConnection(endpoint);
      const connected = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => { socket.destroy(); resolve(false); }, 500);
        socket.once('connect', () => { clearTimeout(timer); resolve(true); });
        socket.once('error', () => { clearTimeout(timer); resolve(false); });
      });
      if (!connected) { socket.destroy(); continue; }
      if (this.clientId !== id) { socket.destroy(); break; }
      this.socket = socket;
      let buffered = Buffer.alloc(0);
      const handshakeTimeout = setTimeout(() => socket.destroy(), 5000);
      socket.on('error', () => { this.status = t('main.discordUnavailable'); });
      socket.on('close', () => { clearTimeout(handshakeTimeout); if (this.socket === socket) { this.socket = null; this.ready = false; this.status = t('main.discordDisconnected'); } });
      socket.on('data', (chunk) => {
        buffered = Buffer.concat([buffered, chunk]);
        if (buffered.length > 1024 * 1024) { socket.destroy(); return; }
        while (buffered.length >= 8) {
          const op = buffered.readInt32LE(0), size = buffered.readInt32LE(4);
          if (size < 0 || size > 1024 * 1024) { socket.destroy(); return; }
          if (buffered.length < 8 + size) break;
          const body = buffered.subarray(8, 8 + size); buffered = buffered.subarray(8 + size);
          try {
            const payload = JSON.parse(body.toString());
            if (op === 3) this.send(4, payload);
            if (op === 2) socket.destroy();
            if (payload.evt === 'READY') { clearTimeout(handshakeTimeout); this.ready = true; this.status = t('main.discordConnected'); this.sendActivity(); }
            if (payload.evt === 'ERROR') this.status = t('main.discordError', { message: String(payload.data?.message || 'RPC').slice(0, 160) });
          } catch { socket.destroy(); }
        }
      });
      this.send(0, { v: 1, client_id: id });
      this.pending = false; return;
    }
    this.pending = false; this.status = t('main.discordStartApp');
  }
  stop() {
    if (this.ready) { this.activity = null; this.sendActivity(); }
    this.socket?.destroy(); this.socket = null; this.ready = false; this.clientId = ''; this.status = t('main.discordDisabled');
  }
}


export interface PresenceActivity {
  type: 2;
  details: string;
  state: string;
  timestamps?: { start: number; end: number };
  buttons?: Array<{ label: string; url: string }>;
  assets?: { large_image: string; large_text: string };
  instance: false;
}

/**
 * Чистая сборка Rich Presence payload (без IO) — вынесена ради юнит-тестов.
 * assets.large_image отправляем только для публичного https-URL (Discord сам проксирует его через
 * свой медиа-прокси). data:-URI и прочие схемы игнорируем — иначе Discord сломает SET_ACTIVITY.
 * `large_text` — то, что друзья видят при наведении на большую картинку.
 */
export function buildPresenceActivity(current: PresenceUpdate | null, nowMs: number = Date.now()): PresenceActivity | null {
  if (!current) return null;
  const position = Math.max(0, current.position);
  const title = current.title.slice(0, 128) || 'Driftune';
  const artwork = typeof current.artworkUrl === 'string' && current.artworkUrl.startsWith('https://')
    ? current.artworkUrl.slice(0, 256)
    : '';
  return {
    type: 2,
    details: title,
    state: `${current.playing ? '' : t('main.discordPausePrefix')}${current.artist}`.slice(0, 128),
    ...(current.playing && current.duration > position ? { timestamps: {
      start: Math.floor(nowMs / 1000 - position), end: Math.floor(nowMs / 1000 + current.duration - position),
    } } : {}),
    ...(current.url?.startsWith('https://soundcloud.com/') ? { buttons: [{ label: t('main.discordListenButton'), url: current.url }] } : {}),
    ...(artwork ? { assets: { large_image: artwork, large_text: title } } : {}),
    instance: false,
  };
}
