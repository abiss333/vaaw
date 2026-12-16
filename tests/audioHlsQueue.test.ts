import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScTrack, StreamResolveResult } from '../src/shared/types';
const mocked = vi.hoisted(() => ({ instances: [] as Array<{ handlers: Record<string, (...args: never[]) => void>; destroy: ReturnType<typeof vi.fn> }> }));
vi.mock('hls.js', () => {
  class FakeHls {
    static Events = { MANIFEST_PARSED: 'manifest', ERROR: 'error' };
    static isSupported() { return true; }
    handlers: Record<string, (...args: never[]) => void> = {};
    destroy = vi.fn(); loadSource = vi.fn(); attachMedia = vi.fn();
    constructor() { mocked.instances.push(this); }
    on(event: string, handler: (...args: never[]) => void) { this.handlers[event] = handler; }
  }
  return { default: FakeHls };
});
import { AudioEngine } from '../src/renderer/services/audioEngine';
const track = { id: 1, title: 'Test' } as ScTrack;
const stream = { url: 'https://example.invalid/audio.m3u8', protocol: 'hls' } as StreamResolveResult;
let play: ReturnType<typeof vi.fn>;
beforeEach(() => {
  mocked.instances.length = 0;
  play = vi.fn(async () => undefined);
  vi.stubGlobal('window', {}); vi.stubGlobal('navigator', {});
  vi.stubGlobal('Audio', class { pause = vi.fn(); play = play; removeAttribute = vi.fn(); load = vi.fn(); addEventListener = vi.fn(); });
});
afterEach(() => vi.unstubAllGlobals());
function engine() { return new AudioEngine({ onError: vi.fn(), onEnded: vi.fn(), onPlayStateChange: vi.fn(), onTimeUpdate: vi.fn() }); }
describe('HLS playback cancellation', () => {
  it('does not start a pending stream after pause or stop', async () => {
    const player = engine(); await player.loadAndPlay(track, stream); player.pause(); mocked.instances[0].handlers.manifest();
    expect(play).not.toHaveBeenCalled();
    await player.loadAndPlay(track, stream); player.stop(); mocked.instances[1].handlers.manifest();
    expect(play).not.toHaveBeenCalled();
  });
  it('ignores events from replaced streams but starts the active one', async () => {
    const player = engine(); await player.loadAndPlay(track, stream); await player.loadAndPlay(track, stream);
    mocked.instances[0].handlers.manifest(); expect(play).not.toHaveBeenCalled();
    mocked.instances[1].handlers.manifest(); expect(play).toHaveBeenCalledOnce();
  });
});
