import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../src/renderer/services/audioEngine';
import type { ScTrack, StreamResolveResult } from '../src/shared/types';
const track = { id: 1, title: 'Test' } as ScTrack;
const stream = { url: 'https://example.invalid/audio', protocol: 'progressive' } as StreamResolveResult;
let audio: { src: string; pause: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; removeAttribute: ReturnType<typeof vi.fn>; load: ReturnType<typeof vi.fn> };
beforeEach(() => {
  audio = undefined as unknown as typeof audio;
  vi.stubGlobal('window', {});
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('Audio', class {
    src = ''; pause = vi.fn(); play = vi.fn(async () => undefined);
    removeAttribute = vi.fn(); load = vi.fn(); addEventListener = vi.fn();
    constructor() { if (!audio) audio = this; }
  });
});
afterEach(() => vi.unstubAllGlobals());
function fixture() {
  const onError = vi.fn();
  return { onError, engine: new AudioEngine({ onError, onEnded: vi.fn(), onPlayStateChange: vi.fn(), onTimeUpdate: vi.fn() }) };
}
describe('audio engine request interruption and teardown', () => {
  it('ignores progressive playback AbortError', async () => {
    const { engine, onError } = fixture();
    audio.play.mockRejectedValue(new DOMException('interrupted', 'AbortError'));
    await expect(engine.loadAndPlay(track, stream)).resolves.toBeUndefined();
    expect(onError).not.toHaveBeenCalled();
  });
  it('still propagates non-AbortError playback failures', async () => {
    const { engine } = fixture(); const error = new DOMException('unsupported', 'NotSupportedError');
    audio.play.mockRejectedValue(error);
    await expect(engine.loadAndPlay(track, stream)).rejects.toBe(error);
  });
  it('removes the src attribute and reloads instead of assigning an empty URL', () => {
    const { engine } = fixture(); audio.src = 'https://example.invalid/audio';
    engine.destroy();
    expect(audio.removeAttribute).toHaveBeenCalledWith('src');
    expect(audio.load).toHaveBeenCalledOnce();
    expect(audio.src).toBe('https://example.invalid/audio');
  });
});
