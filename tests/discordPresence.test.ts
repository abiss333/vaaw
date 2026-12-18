/**
 * Discord Rich Presence — чистая сборка payload (без IPC и сети).
 * Проверяем контракт: assets.large_image только для https, кнопка только для soundcloud.com,
 * timestamps только при проигрывании, обрезка длинных строк.
 */
import { describe, it, expect } from 'vitest';
import { buildPresenceActivity, type PresenceUpdate } from '../src/main/discordPresence';

const base: PresenceUpdate = {
  title: 'Ночной город',
  artist: 'Boreal Sound',
  playing: true,
  position: 61,
  duration: 194,
  url: 'https://soundcloud.com/boreal-sound/nochnoy-gorod',
  artworkUrl: 'https://i1.sndcdn.com/artworks-000000000000-t500x500.jpg',
};

describe('buildPresenceActivity', () => {
  it('null → null (активность очищается)', () => {
    expect(buildPresenceActivity(null, 1_000_000)).toBeNull();
  });

  it('играет: timestamps и кнопка SoundCloud, large_image/large_text', () => {
    const a = buildPresenceActivity(base, 1_000_000_000)!;
    expect(a.type).toBe(2);
    expect(a.details).toBe('Ночной город');
    expect(a.state).toBe('Boreal Sound');
    expect(a.timestamps).toEqual({ start: Math.floor(1_000_000_000 / 1000 - 61), end: Math.floor(1_000_000_000 / 1000 + 194 - 61) });
    expect(a.buttons).toEqual([{ label: 'Слушать в SoundCloud', url: base.url }]);
    expect(a.assets).toEqual({ large_image: base.artworkUrl, large_text: 'Ночной город' });
    expect(a.instance).toBe(false);
  });

  it('на паузе: префикс «Пауза · » и timestamps отсутствуют', () => {
    const a = buildPresenceActivity({ ...base, playing: false }, 1_000_000_000)!;
    expect(a.state).toBe('Пауза · Boreal Sound');
    expect(a.timestamps).toBeUndefined();
  });

  it('data:-URI обложка (демо) — assets не отправляется', () => {
    const a = buildPresenceActivity({ ...base, artworkUrl: 'data:image/svg+xml;base64,AAAA' }, 1_000_000_000)!;
    expect(a.assets).toBeUndefined();
  });

  it('http (не https) и прочие схемы — assets не отправляется', () => {
    for (const artworkUrl of ['http://i1.sndcdn.com/artworks-x-t500x500.jpg', 'javascript:alert(1)', 'ftp://example.com/a.jpg', '']) {
      expect(buildPresenceActivity({ ...base, artworkUrl }, 1_000_000_000)!.assets).toBeUndefined();
    }
  });

  it('без artworkUrl — assets отсутствует (Discord покажет иконку приложения)', () => {
    const { artworkUrl, ...rest } = base;
    expect(buildPresenceActivity(rest, 1_000_000_000)!.assets).toBeUndefined();
  });

  it('неподходящий URL кнопки — кнопки нет (только https://soundcloud.com/)', () => {
    for (const url of ['https://evil.example.com/track', 'http://soundcloud.com/x', undefined]) {
      expect(buildPresenceActivity({ ...base, url }, 1_000_000_000)!.buttons).toBeUndefined();
    }
  });

  it('длинные поля обрезаются до 128 символов, large_text — тоже', () => {
    const long = 'Д'.repeat(400);
    const a = buildPresenceActivity({ ...base, title: long, artist: long, artworkUrl: 'https://i1.sndcdn.com/a.jpg'.repeat(30) }, 1_000_000_000)!;
    expect(a.details).toHaveLength(128);
    expect(a.state.length).toBeLessThanOrEqual(128);
    expect(a.assets?.large_image.length).toBeLessThanOrEqual(256);
    expect(a.assets?.large_text).toBe(a.details);
  });

  it('пустое название — фолбэк «Driftune»', () => {
    const a = buildPresenceActivity({ ...base, title: '' }, 1_000_000_000)!;
    expect(a.details).toBe('Driftune');
  });

  it('position > duration (на конце трека) — timestamps отсутствует', () => {
    const a = buildPresenceActivity({ ...base, position: 300, duration: 194 }, 1_000_000_000)!;
    expect(a.timestamps).toBeUndefined();
  });
});
