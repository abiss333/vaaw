import net from 'node:net';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';

export interface PresenceUpdate { title: string; artist: string; playing: boolean; position: number; duration: number; url?: string }
/** Local Discord IPC only. No user token, Discord login, or remote server. */
export class DiscordPresence {
  private socket: net.Socket | null = null;
  private ready = false;
  private clientId = '';
  private activity: PresenceUpdate | null = null;
  private status = 'Выключено';
  private pending = false;
  private lastAttempt = 0;
  getStatus() { return this.status; }
  update(clientId: string, activity: PresenceUpdate | null) {
    const id = clientId.trim();
    if (!/^\d{17,22}$/.test(id)) { this.stop(); this.status = id ? 'Некорректный Application ID' : 'Выключено'; return; }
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
    const current = this.activity;
    const position = current ? Math.max(0, current.position) : 0;
    this.send(1, { cmd: 'SET_ACTIVITY', nonce: randomUUID(), args: { pid: process.pid,
      activity: current ? {
        type: 2, details: current.title.slice(0, 128) || 'WaveCloud',
        state: `${current.playing ? '' : 'Пауза · '}${current.artist}`.slice(0, 128),
        ...(current.playing && current.duration > position ? { timestamps: {
          start: Math.floor(Date.now() / 1000 - position), end: Math.floor(Date.now() / 1000 + current.duration - position),
        } } : {}),
        ...(current.url?.startsWith('https://soundcloud.com/') ? { buttons: [{ label: 'Слушать в SoundCloud', url: current.url }] } : {}),
        instance: false,
      } : null,
    } });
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
      socket.on('error', () => { this.status = 'Discord недоступен'; });
      socket.on('close', () => { clearTimeout(handshakeTimeout); if (this.socket === socket) { this.socket = null; this.ready = false; this.status = 'Discord отключён'; } });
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
            if (payload.evt === 'READY') { clearTimeout(handshakeTimeout); this.ready = true; this.status = 'Подключено'; this.sendActivity(); }
            if (payload.evt === 'ERROR') this.status = `Ошибка Discord: ${String(payload.data?.message || 'RPC').slice(0, 160)}`;
          } catch { socket.destroy(); }
        }
      });
      this.send(0, { v: 1, client_id: id });
      this.pending = false; return;
    }
    this.pending = false; this.status = 'Запустите Discord на этом компьютере';
  }
  stop() {
    if (this.ready) { this.activity = null; this.sendActivity(); }
    this.socket?.destroy(); this.socket = null; this.ready = false; this.clientId = ''; this.status = 'Выключено';
  }
}
