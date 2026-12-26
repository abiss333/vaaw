// @vitest-environment jsdom
/**
 * Личные сообщения с вложением трека: парсинг ссылки, карточка, отправка.
 * Контракт SoundCloud проверяется по факту кода: тело POST — только { contents },
 * вложение — ссылка в тексте + локальное поле attachment (см. src/shared/messageTrack.ts).
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundCloudApi } from '../src/main/soundcloud/api';
import type { ClientIdService } from '../src/main/soundcloud/clientId';
import * as httpClient from '../src/main/network/httpClient';
import {
  attachmentFromTrack,
  extractTrackPermalinks,
  normalizeTrackPermalink,
  parseMessageTrackAttachment,
  stripTrackLinks,
  withParsedTrackAttachment,
} from '../src/shared/messageTrack';
import type { ScMessage, ScTrack } from '../src/shared/types';
import { createBrowserDemoBridge } from '../src/renderer/services/bridge';
import { MessageTrackCard, clearMessageTrackResolveCache } from '../src/renderer/components/MessageTrackCard';

const demoTrack = {
  id: 1001,
  urn: 'soundcloud:tracks:1001',
  title: 'Night Drive',
  permalink_url: 'https://soundcloud.com/driftune-demo/track-1001',
  artwork_url: 'data:image/svg+xml;utf8,<svg/>',
  duration: 194000,
  user: { id: 501, username: 'Kaito & Northside' },
} as unknown as ScTrack;

const msg = (content: string, over: Partial<ScMessage> = {}): ScMessage => ({
  id: 'm1',
  conversation_id: 'c1',
  content,
  sent_at: new Date().toISOString(),
  ...over,
});

describe('normalizeTrackPermalink', () => {
  it('принимает трековые пермалинки soundcloud.com и поддоменов', () => {
    expect(normalizeTrackPermalink('https://soundcloud.com/kaito/night-drive')).toBe('https://soundcloud.com/kaito/night-drive');
    expect(normalizeTrackPermalink('https://m.soundcloud.com/kaito/night-drive')).toBe('https://m.soundcloud.com/kaito/night-drive');
    expect(normalizeTrackPermalink('https://soundcloud.com/kaito/night-drive?si=abc&ref=x#t=12')).toBe('https://soundcloud.com/kaito/night-drive');
    expect(normalizeTrackPermalink('https://soundcloud.com/kaito/night-drive.')).toBe('https://soundcloud.com/kaito/night-drive');
  });

  it('отбраковывает нетрековые и недоверенные адреса', () => {
    for (const bad of [
      'http://soundcloud.com/a/b',
      'https://evil.example/a/b',
      'https://soundcloud.com',
      'https://soundcloud.com/a',
      'https://soundcloud.com/a/b/c',
      'https://soundcloud.com/sets/my-set',
      'https://soundcloud.com/users/1001',
      'https://soundcloud.com/search/tracks',
      'https://soundcloud.com/%6bey/track',
      'javascript:alert(1)',
      '',
    ]) {
      expect(normalizeTrackPermalink(bad), bad).toBeNull();
    }
  });
});

describe('parseMessageTrackAttachment / stripTrackLinks', () => {
  const trackUrl = 'https://soundcloud.com/kaito/night-drive';

  it('находит ссылку в тексте и убирает её из отображения', () => {
    const content = `Слушай вот это:\n${trackUrl} — это лучшее за неделю`;
    expect(extractTrackPermalinks(content)).toEqual([trackUrl]);
    const attachment = parseMessageTrackAttachment(content);
    expect(attachment).toEqual({ type: 'track', permalinkUrl: trackUrl });
    const display = stripTrackLinks(content);
    expect(display).not.toContain(trackUrl);
    expect(display).toContain('лучшее за неделю');
  });

  it('пустое сообщение-вложение: текст без ссылки не показывается', () => {
    expect(stripTrackLinks(trackUrl)).toBe('');
  });

  it('нет трековой ссылки — attachment не появляется, текст не трогаем', () => {
    expect(parseMessageTrackAttachment('просто текст')).toBeNull();
    expect(withParsedTrackAttachment(msg('просто текст')).attachment).toBeUndefined();
    expect(stripTrackLinks('https://example.com/a/b')).toBe('https://example.com/a/b');
  });

  it('существующее вложение не перетирается', () => {
    const existing = { type: 'track' as const, permalinkUrl: trackUrl, trackId: 42, title: 'X' };
    const out = withParsedTrackAttachment(msg(trackUrl, { attachment: existing }));
    expect(out.attachment).toBe(existing);
  });

  it('attachmentFromTrack заполняет карточку из объекта трека', () => {
    const a = attachmentFromTrack(demoTrack)!;
    expect(a).toMatchObject({
      type: 'track',
      trackId: 1001,
      title: 'Night Drive',
      artist: 'Kaito & Northside',
      durationMs: 194000,
      permalinkUrl: 'https://soundcloud.com/driftune-demo/track-1001',
    });
    expect(attachmentFromTrack(null)).toBeNull();
  });
});

describe('getConversationMessages с треком (mock httpRequest)', () => {
  const mockClientIdService = {
    getClientId: vi.fn(async () => 'cid123'),
    getAppVersion: vi.fn(() => '1795781941'),
  } as unknown as ClientIdService;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('размечает сообщение со ссылкой на трек без сетевого resolve', async () => {
    const spy = vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr) => {
      const url = new URL(urlStr);
      if (url.pathname.endsWith('/messages')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T,>() =>
            ({
              collection: [
                { id: 1, conversation_id: 'c1', content: 'го сюда https://soundcloud.com/kaito/night-drive', sent_at: '2026-12-01T10:00:00Z' },
                { id: 2, conversation_id: 'c1', content: 'просто текст', sent_at: '2026-12-01T10:01:00Z' },
              ],
              next_href: null,
            }) as T,
        };
      }
      return { status: 404, headers: {}, body: '{}', json: <T,>() => ({}) as T };
    });

    const api = new SoundCloudApi(mockClientIdService, () => undefined, () => 'tok', () => undefined as never);
    const page = await api.getConversationMessages(100, 200);
    expect(page.items).toHaveLength(2);
    expect(page.items[0].attachment).toEqual({ type: 'track', permalinkUrl: 'https://soundcloud.com/kaito/night-drive' });
    expect(page.items[1].attachment).toBeUndefined();
    // resolve на этапе нормализации не вызывается: карточка резолвится лениво в UI
    expect(spy.mock.calls.some(([u]) => new URL(String(u)).pathname === '/resolve')).toBe(false);
  });

  it('sendMessage: тело — только { contents } с permalink, attachment обогащается локально', async () => {
    let sentBody: Record<string, unknown> | null = null;
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr, init) => {
      const url = new URL(urlStr);
      if (init?.method === 'POST' && url.pathname === '/users/100/conversations/200') {
        sentBody = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T,>() =>
            ({
              id: 'c-1',
              read: true,
              users: [
                { id: 100, username: 'Me' },
                { id: 200, username: 'Other' },
              ],
              last_message: {
                id: 'm-9',
                conversation_id: 'c-1',
                content: sentBody && String(sentBody.contents),
                sent_at: '2026-12-02T10:00:00Z',
              },
            }) as T,
        };
      }
      return { status: 404, headers: {}, body: '{}', json: <T,>() => ({}) as T };
    });

    const api = new SoundCloudApi(mockClientIdService, () => undefined, () => 'tok', () => undefined as never);
    const conv = await api.sendMessage(100, 200, 'го https://soundcloud.com/driftune-demo/track-1001', demoTrack);
    // Тело запроса честное: никаких выдуманных полей вложения
    expect(sentBody).toEqual({ contents: 'го https://soundcloud.com/driftune-demo/track-1001' });
    expect(conv.last_message?.attachment?.type).toBe('track');
    expect(conv.last_message?.attachment?.trackId).toBe(1001);
    expect(conv.last_message?.attachment?.title).toBe('Night Drive');
  });
});

describe('демо-мост: отправка трека и resolve', () => {
  it('демо sendMessage возвращает карточку с полями трека без сети', async () => {
    const bridge = createBrowserDemoBridge();
    const contents = 'послушай\nhttps://soundcloud.com/driftune-demo/track-1001';
    const conv = await bridge.sendMessage(503, contents, demoTrack);
    expect(conv.last_message?.content).toContain('driftune-demo/track-1001');
    expect(conv.last_message?.attachment?.trackId).toBe(1001);
    expect(conv.last_message?.attachment?.title).toBe('Night Drive');
  });

  it('демо resolveTrackPermalink отдаёт трек по track-N, иначе null', async () => {
    const bridge = createBrowserDemoBridge();
    expect((await bridge.resolveTrackPermalink('https://soundcloud.com/driftune-demo/track-1001'))?.id).toBe(1001);
    expect(await bridge.resolveTrackPermalink('https://soundcloud.com/driftune-demo/track-9999')).toBeNull();
    expect(await bridge.resolveTrackPermalink('http://soundcloud.com/driftune-demo/track-1001')).toBeNull();
  });

  it('демо-диалог с треком разбирается при чтении', async () => {
    const bridge = createBrowserDemoBridge();
    const page = await bridge.getConversationMessages(503, null);
    const trackMsg = page.items.find((m) => m.id === 'm-503-track');
    expect(trackMsg?.attachment?.permalinkUrl).toBe('https://soundcloud.com/driftune-demo/track-1001');
    const textOnly = page.items.find((m) => m.id === 'm-503-1');
    expect(textOnly?.attachment).toBeUndefined();
  });
});

describe('MessageTrackCard', () => {
  let host: HTMLDivElement;
  let root: Root;
  const attachment = { type: 'track' as const, permalinkUrl: 'https://soundcloud.com/kaito/night-drive' };
  const track: ScTrack = {
    ...demoTrack,
    id: 4242,
    title: 'Resolved Track',
    user: { id: 7, username: 'Resolved Artist' } as never,
  };

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    clearMessageTrackResolveCache();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  it('после resolve показывает карточку; клик по обложке вызывает onPlayTrack (блок E)', async () => {
    const onPlayTrack = vi.fn();
    const onResolveTrack = vi.fn(async () => track);
    await act(async () => {
      root.render(createElement(MessageTrackCard, { attachment, onPlayTrack, onResolveTrack }));
    });
    expect(onResolveTrack).toHaveBeenCalledWith('https://soundcloud.com/kaito/night-drive');
    expect(host.textContent).toContain('Resolved Track');
    expect(host.textContent).toContain('Resolved Artist');

    // Play живёт на обложке (первая кнопка с aria-label), справа — только шеринг
    const buttons = [...host.querySelectorAll('button')];
    const play = buttons.find((b) => b.getAttribute('aria-label') === 'Воспроизвести')!;
    expect(play).toBeTruthy();
    await act(async () => {
      play.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onPlayTrack).toHaveBeenCalledWith(track);
    const share = buttons.find((b) => b.getAttribute('aria-label') === 'Копировать ссылку');
    expect(share).toBeTruthy();
  });

  it('клик справа копирует ссылку на трек в буфер обмена (блок E)', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const onResolveTrack = vi.fn(async () => track);
    await act(async () => {
      root.render(createElement(MessageTrackCard, { attachment, onPlayTrack: vi.fn(), onResolveTrack }));
    });
    const share = [...host.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Копировать ссылку')!;
    await act(async () => {
      share.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(writeText).toHaveBeenCalledWith('https://soundcloud.com/kaito/night-drive');
  });

  it('неуспешная загрузка даёт рабочую внешнюю ссылку вместо битой карточки', async () => {
    const onResolveTrack = vi.fn(async () => null);
    await act(async () => {
      root.render(createElement(MessageTrackCard, { attachment, onPlayTrack: vi.fn(), onResolveTrack }));
    });
    expect(host.textContent).toContain('soundcloud.com/kaito/night-drive');
  });

  it('локальное вложение без сети: карточка сразу готова, resolve не вызывается', async () => {
    const onResolveTrack = vi.fn(async () => null);
    const local = { type: 'track' as const, trackId: 1001, title: 'Local', artist: 'Demo Artist', durationMs: 60000, artworkUrl: null };
    await act(async () => {
      root.render(createElement(MessageTrackCard, { attachment: local, onPlayTrack: vi.fn(), onResolveTrack }));
    });
    expect(onResolveTrack).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Local');
    expect(host.textContent).toContain('Demo Artist');
  });
});
