import { describe, expect, it } from 'vitest';
import {
  findActiveLyricsLineIndex,
  parseLrcLyrics,
  LYRICS_SYNC_LOOKAHEAD_MS,
} from '../src/shared/lyrics';

const lines = [
  { timeMs: 0, text: 'intro' },
  { timeMs: 5000, text: 'verse 1' },
  { timeMs: 10000, text: 'chorus' },
];

describe('findActiveLyricsLineIndex', () => {
  it('returns -1 before the first line starts', () => {
    expect(findActiveLyricsLineIndex(lines, -1000 - LYRICS_SYNC_LOOKAHEAD_MS, 0)).toBe(-1);
    // с lookahead строка появляется немного раньше своего таймстампа
    expect(findActiveLyricsLineIndex(lines, -LYRICS_SYNC_LOOKAHEAD_MS - 1)).toBe(-1);
  });
  it('highlights the line when its timestamp is reached', () => {
    expect(findActiveLyricsLineIndex(lines, 0, 0)).toBe(0);
    expect(findActiveLyricsLineIndex(lines, 4999, 0)).toBe(0);
    expect(findActiveLyricsLineIndex(lines, 5000, 0)).toBe(1);
    expect(findActiveLyricsLineIndex(lines, 9999, 0)).toBe(1);
    expect(findActiveLyricsLineIndex(lines, 10000, 0)).toBe(2);
  });
  it('applies a small lookahead so the highlight leads the vocal', () => {
    // 150 мс до строки — уже подсвечиваем (lookahead 200 мс)
    expect(findActiveLyricsLineIndex(lines, 4850)).toBe(1);
    expect(findActiveLyricsLineIndex(lines, 4700)).toBe(0);
  });
  it('handles seeking: position jumps both backwards and forwards', () => {
    expect(findActiveLyricsLineIndex(lines, 9900, 0)).toBe(1);
    expect(findActiveLyricsLineIndex(lines, 12345, 0)).toBe(2);
    expect(findActiveLyricsLineIndex(lines, 1000, 0)).toBe(0);
    expect(findActiveLyricsLineIndex(lines, 12345)).toBe(2);
  });
  it('returns -1 for empty line lists', () => {
    expect(findActiveLyricsLineIndex([], 5000)).toBe(-1);
  });
});

describe('parseLrcLyrics', () => {
  it('parses LRC timestamps with centisecond precision', () => {
    const out = parseLrcLyrics('[00:05.50]привет\n[01:15.25]мир');
    expect(out).toEqual([
      { timeMs: 5500, text: 'привет' },
      { timeMs: 75250, text: 'мир' },
    ]);
  });
  it('applies the official [offset:] tag (positive offset shows lines earlier)', () => {
    const out = parseLrcLyrics('[offset:+1000]\n[00:10.00]строка');
    expect(out[0].timeMs).toBe(9000);
  });
  it('keeps multiple timestamps on one line as separate entries', () => {
    const out = parseLrcLyrics('[00:01.00][00:31.00]повтор припева');
    expect(out.map((l) => l.timeMs)).toEqual([1000, 31000]);
  });
});
