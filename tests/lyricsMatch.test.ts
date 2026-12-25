import { describe, expect, it } from 'vitest';
import {
  cleanTrackQueryForLyrics,
  extractTimedLrcFromDescription,
  normalizeLyricsMatchKey,
  pickBestLrclibHit,
  scoreLrclibHit,
} from '../src/shared/lyrics';

describe('normalizeLyricsMatchKey', () => {
  it('lowercases, strips diacritics and punctuation', () => {
    expect(normalizeLyricsMatchKey('Beyoncé')).toBe('beyonce');
    expect(normalizeLyricsMatchKey('тёмная  НОЧЬ')).toBe('темная ночь');
  });
});

describe('cleanTrackQueryForLyrics', () => {
  it('strips official/audio/video suffixes without parens', () => {
    expect(cleanTrackQueryForLyrics('Midnight City - Official Audio').title).toBe('Midnight City');
    expect(cleanTrackQueryForLyrics('Midnight City - Official Music Video').title).toBe('Midnight City');
    expect(cleanTrackQueryForLyrics('Song (Official Video)').title).toBe('Song');
    expect(cleanTrackQueryForLyrics('Song [Official Audio]').title).toBe('Song');
    expect(cleanTrackQueryForLyrics('Song (Remastered 2011)').title).toBe('Song');
  });
  it('keeps hyphen inside legit titles', () => {
    expect(cleanTrackQueryForLyrics('AC/DC - Thunderstruck').title).toBe('Thunderstruck');
  });
});

describe('scoreLrclibHit / pickBestLrclibHit', () => {
  const target = { title: 'midnight city', artist: 'm83', durationSec: 243 };

  it('exact title + artist + duration wins', () => {
    const hit = { trackName: 'Midnight City', artistName: 'M83', duration: 243, syncedLyrics: '[00:10.00]x' };
    const { score, titleMatch, artistMatch, durationClose } = scoreLrclibHit(hit, target);
    expect(titleMatch && artistMatch && durationClose).toBe(true);
    expect(score).toBeGreaterThanOrEqual(90);
    expect(pickBestLrclibHit([hit], target)).toBe(hit);
  });

  it('rejects the classic wrong-artist hit with same title', () => {
    const wrong = { trackName: 'Midnight City', artistName: 'Some Random Cover Band', duration: 250, syncedLyrics: '[00:10.00]x' };
    const common = { trackName: 'Midnight City (Radio Edit)', artistName: 'M83', duration: 199, syncedLyrics: '[00:10.00]x' };
    const picked = pickBestLrclibHit([wrong, common], target);
    expect(picked).not.toBe(wrong);
  });

  it('rejects everything when duration is wildly different and artist does not match', () => {
    const junk = { trackName: 'Midnight City', artistName: 'Unknown', duration: 30, syncedLyrics: '[00:01.00]x' };
    expect(pickBestLrclibHit([junk], target)).toBeNull();
  });

  it('accepts exact-title LRC hit when duration is unknown', () => {
    const hit = { trackName: 'midnight city', artistName: 'M83', duration: null, syncedLyrics: '[00:10.00]x' };
    expect(pickBestLrclibHit([hit], { ...target, durationSec: 0 })).toBe(hit);
  });

  it('rejects unrelated hit with no shared tokens, duration or artist', () => {
    const junk = { trackName: 'Cherry Blossom', artistName: 'Other', duration: null, plainLyrics: 'lalala' };
    expect(pickBestLrclibHit([junk], { ...target, durationSec: 0 })).toBeNull();
  });

  it('prefers synced versions on otherwise equal scores', () => {
    const plain = { trackName: 'midnight city', artistName: 'M83', duration: 243, plainLyrics: 'text' };
    const synced = { trackName: 'midnight city', artistName: 'M83', duration: 243, syncedLyrics: '[00:10.00]x' };
    expect(pickBestLrclibHit([plain, synced], target)).toBe(synced);
  });
});

describe('extractTimedLrcFromDescription', () => {
  it('parses timestamped LRC lines out of a noisy description', () => {
    const desc = [
      'Это мой новый трек, слушайте везде!',
      '[00:05.20]первая строка',
      '[00:12.00]вторая строка',
      '[01:03.75]третья строка',
      'Подписывайтесь и ставьте лайки',
      '[01:30.10]четвёртая строка',
    ].join('\n');
    const out = extractTimedLrcFromDescription(desc);
    expect(out).not.toBeNull();
    expect(out!.lines.map((l) => l.timeMs)).toEqual([5200, 12000, 63750, 90100]);
    expect(out!.lines.map((l) => l.text)).not.toContain('Подписывайтесь и ставьте лайки');
    expect(out!.plainText.split('\n')).toHaveLength(4);
  });

  it('returns null when the description has no timestamps', () => {
    expect(extractTimedLrcFromDescription('просто текст песни\nбез меток')).toBeNull();
    expect(extractTimedLrcFromDescription('')).toBeNull();
    expect(extractTimedLrcFromDescription(null)).toBeNull();
  });

  it('returns null for a lone timestamped line (not a lyric sheet)', () => {
    expect(extractTimedLrcFromDescription('чатик [00:01.00] раз\nпросто текст')).toBeNull();
  });
});
