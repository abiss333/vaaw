import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ messages: [] as Array<{ op: number; payload: Record<string, any> }>, endpoints: [] as string[] }));
vi.mock('node:net', async () => {
  const { EventEmitter } = await import('node:events');
  class Socket extends EventEmitter {
    destroyed = false;
    constructor() { super(); queueMicrotask(() => this.emit('connect')); }
    write(data: Buffer) {
      const op = data.readInt32LE(0), payload = JSON.parse(data.subarray(8).toString());
      state.messages.push({ op, payload });
      if (op === 0) {
        const body = Buffer.from(JSON.stringify({ evt: 'READY' }));
        const header = Buffer.alloc(8); header.writeInt32LE(1); header.writeInt32LE(body.length, 4);
        queueMicrotask(() => this.emit('data', Buffer.concat([header, body])));
      }
      return true;
    }
    destroy() { this.destroyed = true; this.emit('close'); return this; }
  }
  return { default: { createConnection: (endpoint: string) => { state.endpoints.push(endpoint); return new Socket(); } } };
});
import { DiscordPresence } from '../src/main/discordPresence';
beforeEach(() => { state.messages.length = 0; state.endpoints.length = 0; });
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
describe('Discord local presence', () => {
  it('is opt-in and rejects invalid application IDs without opening a connection', () => {
    const presence = new DiscordPresence();
    presence.update('', null); expect(presence.getStatus()).toBe('Выключено');
    presence.update('invalid', null); expect(state.endpoints).toHaveLength(0);
    expect(presence.getStatus()).toContain('Некорректный');
  });
  it('handshakes locally and updates track, pause, progress and clearing', async () => {
    const presence = new DiscordPresence();
    const track = { title: 'Song', artist: 'Artist', playing: true, position: 20, duration: 180, url: 'https://soundcloud.com/artist/song' };
    presence.update('123456789012345678', track); await turn();
    expect(presence.getStatus()).toBe('Подключено');
    expect(state.endpoints[0]).toContain('discord-ipc-0');
    expect(state.messages[0].payload).toEqual({ v: 1, client_id: '123456789012345678' });
    let activity = state.messages.at(-1)!.payload.args.activity;
    expect(activity.details).toBe('Song'); expect(activity.timestamps.end - activity.timestamps.start).toBe(180);
    presence.update('123456789012345678', { ...track, title: 'Next', playing: false });
    activity = state.messages.at(-1)!.payload.args.activity;
    expect(activity.details).toBe('Next'); expect(activity.state).toContain('Пауза'); expect(activity.timestamps).toBeUndefined();
    presence.stop(); expect(state.messages.at(-1)!.payload.args.activity).toBeNull();
  });
});
