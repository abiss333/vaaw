/**
 * StreamPrefetchCache: пре-резолв следующего потока прячет задержку (особенно обход региона).
 */
import { describe, expect, it, vi } from 'vitest';
import { PREFETCH_TTL_MS, StreamPrefetchCache } from '../src/renderer/services/streamPrefetch';
import type { StreamResolveResult } from '../src/shared/types';

const streamFor = (url: string): StreamResolveResult => ({
  url,
  protocol: 'hls',
  mimeType: 'application/vnd.apple.mpegurl',
  preset: 'mp3_0.16',
  snipped: false,
});

describe('StreamPrefetchCache', () => {
  it('take без begin → null; peek тоже null', () => {
    const cache = new StreamPrefetchCache();
    expect(cache.take(1)).toBeNull();
    expect(cache.peek(1)).toBeNull();
  });

  it('begin + take возвращает разрешённый поток (одноразово)', async () => {
    const cache = new StreamPrefetchCache();
    const loader = vi.fn().mockResolvedValue(streamFor('https://cdn/x.m3u8'));
    cache.begin(42, loader);
    await vi.waitFor(() => expect(cache.peek(42)).not.toBeNull());
    expect(cache.take(42)?.url).toBe('https://cdn/x.m3u8');
    expect(cache.take(42)).toBeNull(); // запись забирается один раз
  });

  it('протухшая запись (старше TTL) не выдаётся', async () => {
    const cache = new StreamPrefetchCache();
    cache.begin(7, () => Promise.resolve(streamFor('https://cdn/old.m3u8')));
    await vi.waitFor(() => expect(cache.peek(7)).not.toBeNull());
    const future = Date.now() + PREFETCH_TTL_MS + 1_000;
    expect(cache.peek(7, future)).toBeNull();
    expect(cache.take(7, future)).toBeNull();
  });

  it('begin не плодит параллельные запросы для одного trackId', async () => {
    const cache = new StreamPrefetchCache();
    let resolveLoader: ((s: StreamResolveResult) => void) | null = null;
    const loader = vi.fn().mockImplementation(() => new Promise<StreamResolveResult>((res) => { resolveLoader = res; }));
    cache.begin(9, loader);
    cache.begin(9, loader); // повторный вызов, пока первый в полёте
    expect(loader).toHaveBeenCalledTimes(1);
    resolveLoader!(streamFor('https://cdn/y.m3u8'));
    await vi.waitFor(() => expect(cache.peek(9)).not.toBeNull());
  });

  it('ошибка loader проглатывается, кэш пуст', async () => {
    const cache = new StreamPrefetchCache();
    cache.begin(11, () => Promise.reject(new Error('region blocked')));
    await vi.waitFor(() => expect(cache.isPending(11)).toBe(false));
    expect(cache.peek(11)).toBeNull();
  });

  it('поток без url не кэшируется', async () => {
    const cache = new StreamPrefetchCache();
    cache.begin(13, () => Promise.resolve({ ...streamFor(''), url: '' }));
    await vi.waitFor(() => expect(cache.isPending(13)).toBe(false));
    expect(cache.peek(13)).toBeNull();
  });

  it('begin для другого trackId заменяет запись после резолва', async () => {
    const cache = new StreamPrefetchCache();
    cache.begin(1, () => Promise.resolve(streamFor('https://cdn/a.m3u8')));
    await vi.waitFor(() => expect(cache.peek(1)).not.toBeNull());
    cache.begin(2, () => Promise.resolve(streamFor('https://cdn/b.m3u8')));
    await vi.waitFor(() => expect(cache.peek(2)).not.toBeNull());
    expect(cache.peek(1)).toBeNull(); // старый слот перезаписан
  });
});
