// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FeedControls } from '../src/renderer/components/FeedControls';
import type { ScTrack } from '../src/shared/types';

it('plays the full feed in order or starts shuffle without mutating the list', () => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div'); document.body.appendChild(host); const root = createRoot(host);
  const tracks = [{ id: 1 }, { id: 2 }] as ScTrack[]; const onPlay = vi.fn();
  act(() => root.render(createElement(FeedControls, { tracks, onPlay })));
  const buttons = host.querySelectorAll('button');
  act(() => buttons[0].click()); expect(onPlay).toHaveBeenCalledWith(tracks[0], tracks, false);
  vi.spyOn(Math, 'random').mockReturnValue(.9);
  act(() => buttons[1].click()); expect(onPlay).toHaveBeenCalledWith(tracks[1], tracks, true);
  expect(tracks.map(track => track.id)).toEqual([1, 2]);
  act(() => root.render(createElement(FeedControls, { tracks: [], onPlay })));
  expect([...host.querySelectorAll('button')].every(button => button.disabled)).toBe(true);
  act(() => root.unmount()); host.remove(); vi.restoreAllMocks();
});
