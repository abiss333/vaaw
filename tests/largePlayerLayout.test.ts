import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ImmersiveNowPlaying } from '../src/renderer/components/ImmersiveNowPlaying';
import type { ScTrack } from '../src/shared/types';
const noop = () => undefined;
function render() {
  return renderToStaticMarkup(React.createElement(ImmersiveNowPlaying, {
    track: { id: 1, title: 'Track', duration: 86000, artwork_url: 'https://img.soundcloud.com/t500x500/test.jpg', user: { id: 2, username: 'Artist' } } as ScTrack,
    waveform: null, isPlaying: false, currentMs: 0, durationMs: 86000, bufferedRatio: 0,
    volume: .5, shuffle: false, repeat: 'off', isLiked: true, isReposted: false,
    accentColor: '#223dff', onClose: noop, onTogglePlay: noop, onNext: noop, onPrev: noop,
    onSeek: noop, onVolumeChange: noop, onToggleShuffle: noop, onCycleRepeat: noop,
    onToggleLike: noop, onDislike: noop, onToggleRepost: noop, onAddToPlaylist: noop,
    onAddToQueue: noop,
  }));
}
describe('large player layout regression', () => {
  it('renders the collapse control only on the artwork (no chevron arrow)', () => {
    const html = render();
    // Стрелка «назад» убрана по новой пачке доработок: выход из большого плеера — только кликом по обложке.
    expect(html.match(/aria-label="Свернуть плеер"/g)).toHaveLength(1);
  });
  it('does not render a mini-player button or a clipped artwork glow', () => {
    const html = render();
    expect(html).not.toContain('Режим мини-плеера');
    const artwork = html.match(/<img[^>]*>/)?.[0];
    expect(artwork).toBeDefined(); expect(artwork).not.toContain('box-shadow');
  });
  it('does not append hex opacity to rgb colors', () => {
    expect(render()).not.toMatch(/rgb\([^)]*\)(?:88|4d)/);
  });
});
