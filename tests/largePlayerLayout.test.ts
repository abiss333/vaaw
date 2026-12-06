import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NowPlayingOverlay } from '../src/renderer/components/NowPlayingOverlay';
import type { ScTrack } from '../src/shared/types';
const noop = () => undefined;
function render() {
  return renderToStaticMarkup(React.createElement(NowPlayingOverlay, {
    track: { id: 1, title: 'Track', duration: 86000, user: { id: 2, username: 'Artist' } } as ScTrack,
    waveform: null, isPlaying: false, currentMs: 0, durationMs: 86000, bufferedRatio: 0,
    volume: .5, shuffle: false, repeat: 'off', isLiked: true, isReposted: false, eqEnabled: false,
    accentColor: '#223dff', onClose: noop, onTogglePlay: noop, onNext: noop, onPrev: noop,
    onSeek: noop, onVolumeChange: noop, onToggleShuffle: noop, onCycleRepeat: noop,
    onToggleLike: noop, onDislike: noop, onToggleRepost: noop, onAddToPlaylist: noop,
    onAddToQueue: noop, onOpenEqualizer: noop,
  }));
}
describe('large player layout regression', () => {
  it('renders exactly one collapse button', () => {
    const html = render();
    expect(html.match(/aria-label="Свернуть большой плеер"/g)).toHaveLength(1);
    expect(html.match(/Свернуть<\/button>/g)).toHaveLength(1);
  });
  it('does not render a top mini-player button or clipped artwork glow', () => {
    const html = render();
    expect(html).not.toContain('Режим мини-плеера');
    const artwork = html.match(/<div data-player-artwork[^>]*>/)?.[0];
    expect(artwork).toBeDefined(); expect(artwork).not.toContain('box-shadow');
  });
  it('does not append hex opacity to rgb colors', () => {
    expect(render()).not.toMatch(/rgb\([^)]*\)(?:88|4d)/);
  });
});
