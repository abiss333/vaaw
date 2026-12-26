// @vitest-environment jsdom
/**
 * EntityLink (этап 6): UserLink/TrackLink — кликабельные имена сущностей.
 * Кнопка без фона ведёт на профиль/ страницу трека и не всплывает к строке;
 * без положительного id или обработчика имя остаётся обычным текстом.
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrackLink, UserLink } from '../src/renderer/components/EntityLink';
import { dedupeFeedReposts } from '../src/shared/feed';
import type { ScStreamItem, ScTrack } from '../src/shared/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = React.createElement;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function mount(node: React.ReactNode): Promise<HTMLDivElement> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(node);
  });
  return container;
}

afterEach(async () => {
  if (root) {
    const r = root;
    await act(async () => r.unmount());
    root = null;
  }
  container?.remove();
  container = null;
});

const mkTrack = (over: Partial<ScTrack> = {}): ScTrack =>
  ({
    id: 42,
    urn: 'soundcloud:tracks:42',
    title: 'Test Track',
    permalink_url: 'https://soundcloud.com/x/test-track',
    artwork_url: null,
    duration: 1000,
    user: { id: 7, username: 'artist7' },
    ...over,
  }) as ScTrack;

describe('UserLink', () => {
  it('renders a plain button with underline-on-hover and accent focus ring', async () => {
    const el = await mount(h(UserLink, { userId: 7, onOpen: () => undefined }, 'artist7'));
    const btn = el.querySelector('button');
    expect(btn).not.toBeNull();
    expect(btn!.type).toBe('button');
    expect(btn!.className).toContain('hover:underline');
    expect(btn!.className).toContain('focus-visible:ring-2');
    expect(btn!.className).toContain('focus-visible:ring-[var(--wc-accent)]');
    expect(btn!.className).toContain('text-left');
    expect(btn!.textContent).toBe('artist7');
  });

  it('click opens the profile and does not propagate to the parent row', async () => {
    const onOpen = vi.fn();
    const onRowClick = vi.fn();
    const el = await mount(
      h('div', { onClick: onRowClick }, h(UserLink, { userId: 7, onOpen }, 'artist7'))
    );
    const btn = el.querySelector('button')!;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(7);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('Enter/Space keydown does not propagate to the row', async () => {
    const onRowKeyDown = vi.fn();
    const el = await mount(
      h(
        'div',
        { onKeyDown: onRowKeyDown },
        h(UserLink, { userId: 7, onOpen: () => undefined }, 'artist7')
      )
    );
    const btn = el.querySelector('button')!;
    for (const key of ['Enter', ' ']) {
      await act(async () => {
        btn.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      });
    }
    expect(onRowKeyDown).not.toHaveBeenCalled();
  });

  it('without a positive id or handler it is plain text (span, clicks pass through)', async () => {
    const onRowClick = vi.fn();
    const el = await mount(
      h(
        'div',
        { onClick: onRowClick },
        h(UserLink, { userId: 0, onOpen: () => undefined }, 'nobody'),
        h(UserLink, { userId: 7 }, 'no-handler'),
        h(UserLink, { onOpen: () => undefined }, 'no-id')
      )
    );
    expect(el.querySelector('button')).toBeNull();
    const spans = el.querySelectorAll('span');
    expect(spans.length).toBe(3);
    expect(spans[0].textContent).toBe('nobody');
    await act(async () => {
      spans[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });
});

describe('TrackLink', () => {
  it('click opens the track by object and stops propagation', async () => {
    const track = mkTrack();
    const onOpenTrack = vi.fn();
    const onRowClick = vi.fn();
    const el = await mount(
      h(
        'div',
        { onClick: onRowClick },
        h(TrackLink, { track, onOpenTrack, dataTrackTitle: true }, track.title)
      )
    );
    const btn = el.querySelector('button')!;
    expect(btn).not.toBeNull();
    expect(btn.getAttribute('data-track-title')).not.toBeNull();
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onOpenTrack).toHaveBeenCalledTimes(1);
    expect(onOpenTrack).toHaveBeenCalledWith(track);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('opens by id via onOpenTrackId (trackId prop)', async () => {
    const onOpenTrackId = vi.fn();
    const el = await mount(
      h(TrackLink, { trackId: 99, onOpenTrackId }, 'by id')
    );
    const btn = el.querySelector('button')!;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onOpenTrackId).toHaveBeenCalledWith(99);
    expect(btn.getAttribute('data-track-title')).toBeNull();
  });

  it('falls back to id from the track object when only onOpenTrackId is given', async () => {
    const onOpenTrackId = vi.fn();
    const el = await mount(
      h(TrackLink, { track: mkTrack({ id: 5 }), onOpenTrackId }, 't')
    );
    const btn = el.querySelector('button')!;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onOpenTrackId).toHaveBeenCalledWith(5);
  });

  it('without handlers or positive id it is plain text', async () => {
    const el = await mount(
      h(
        React.Fragment,
        null,
        h(TrackLink, { track: mkTrack() }, 'plain'),
        h(TrackLink, { track: mkTrack({ id: 0 }), onOpenTrackId: () => undefined }, 'zero-id')
      )
    );
    expect(el.querySelector('button')).toBeNull();
    expect(el.textContent).toContain('plain');
    expect(el.textContent).toContain('zero-id');
  });

  it('passes aria-label through to the button', async () => {
    const el = await mount(
      h(TrackLink, { track: mkTrack(), onOpenTrack: () => undefined, ariaLabel: 'Open track' }, 't')
    );
    expect(el.querySelector('button')!.getAttribute('aria-label')).toBe('Open track');
  });
});

describe('feed repost badge data', () => {
  it('dedupeFeedReposts exposes badgeUsers with ids next to badgeText', () => {
    const track = mkTrack({ id: 11 });
    const items = [
      { type: 'track-repost', track, user: { id: 101, username: 'alice' } },
      { type: 'track-repost', track, user: { id: 102, username: 'bob' } },
      { type: 'track-repost', track, user: { id: 101, username: 'alice' } },
      { type: 'track', track: mkTrack({ id: 12 }) },
    ] as unknown as ScStreamItem[];
    const rows = dedupeFeedReposts(items);
    expect(rows).toHaveLength(2);
    expect(rows[0].badgeText).toBeTruthy();
    expect(rows[0].badgeUsers).toEqual([
      { id: 101, name: 'alice' },
      { id: 102, name: 'bob' },
    ]);
    expect(rows[1].badgeUsers).toBeUndefined();
  });
});
