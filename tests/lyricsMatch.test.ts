import { describe, expect, it } from 'vitest';
import {
  cleanTrackQueryForLyrics,
  estimateSyncedLines,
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

describe('estimateSyncedLines', () => {
  const lyrics = [
    '[Куплет 1]',
    'первый куплет первая строка текста',
    'вторая строка первого куплета тоже подлиннее',
    'третья строка продолжает историю',
    '',
    '[Припев]',
    'припевная строка про томйфайндс и мечты',
    'ещё одна строка припева для ритма',
    'и последняя строка этого куплета',
    'замыкающая строка всей песни целиком',
  ].join('\n');

  it('distributes lines across the full duration proportionally', () => {
    const out = estimateSyncedLines(lyrics, 240_000);
    expect(out.length).toBe(lyrics.split('\n').filter((l) => l.trim()).length);
    expect(out[0].timeMs).toBe(0);
    for (let i = 1; i < out.length; i += 1) {
      expect(out[i].timeMs).toBeGreaterThanOrEqual(out[i - 1].timeMs);
    }
    expect(out[out.length - 1].timeMs).toBeLessThan(240_000);
  });

  it('gives section markers almost no time (they are not sung)', () => {
    const out = estimateSyncedLines('[Припев]\n' + 'a'.repeat(50) + '\n' + 'b'.repeat(50) + '\n' + 'c'.repeat(50) + '\n' + 'd'.repeat(50), 200_000);
    const marker = out.find((l) => l.text === '[Припев]')!;
    const next = out.find((l) => l.text.startsWith('a'))!;
    expect(next.timeMs - marker.timeMs).toBeLessThanOrEqual(3000);
  });

  it('returns [] when the track is too short to estimate', () => {
    expect(estimateSyncedLines(lyrics, 20_000)).toEqual([]);
  });
});
