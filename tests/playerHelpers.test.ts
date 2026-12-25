import { describe, expect, it } from 'vitest';
import { selectPreferredTranscoding, selectPreferredTranscodings } from '../src/main/soundcloud/api';
import { downsampleWaveform } from '../src/renderer/utils/waveform';
import { formatCompactNumber, formatDuration, formatHistoryDate, getHighResArtwork } from '../src/renderer/utils/format';

describe('SoundCloud helpers', () => {
  it('prefers non-snipped HLS AAC / progressive MP3 over snipped or DRM transcodings', () => {
    const transcodings = [
      {
        url: 'https://api-v2.soundcloud.com/media/1/stream/cbc-encrypted-hls',
        preset: 'abr_sq',
        duration: 200000,
        snipped: false,
        format: { protocol: 'cbc-encrypted-hls', mime_type: 'audio/mpegurl' },
      },
      {
        url: 'https://api-v2.soundcloud.com/media/1/stream/hls-snipped',
        preset: 'aac_160k',
        duration: 30000,
        snipped: true,
        format: { protocol: 'hls', mime_type: 'audio/ogg' },
      },
      {
        url: 'https://api-v2.soundcloud.com/media/1/stream/hls',
        preset: 'aac_160k',
        duration: 200000,
        snipped: false,
        format: { protocol: 'hls', mime_type: 'audio/mp4' },
      },
      {
        url: 'https://api-v2.soundcloud.com/media/1/stream/progressive',
        preset: 'mp3_1_0',
        duration: 200000,
        snipped: false,
        format: { protocol: 'progressive', mime_type: 'audio/mpeg' },
      },
    ];

    const autoPick = selectPreferredTranscoding(transcodings, 'auto');
    expect(autoPick?.preset).toBe('aac_160k');
    expect(autoPick?.snipped).toBe(false);

    const progPick = selectPreferredTranscoding(transcodings, 'progressive');
    expect(progPick?.format.protocol).toBe('progressive');
  });

  it('selectPreferredTranscodings возвращает несколько вариантов в приоритетном порядке, без дублей', () => {
    const transcodings = [
      { url: 'https://api-v2.soundcloud.com/media/1/stream/hls', preset: 'aac_160k', duration: 200000, snipped: false, format: { protocol: 'hls', mime_type: 'audio/mp4' } },
      { url: 'https://api-v2.soundcloud.com/media/1/stream/progressive', preset: 'mp3_1_0', duration: 200000, snipped: false, format: { protocol: 'progressive', mime_type: 'audio/mpeg' } },
      { url: 'https://api-v2.soundcloud.com/media/1/stream/hls-hi', preset: 'aac_320k', duration: 200000, snipped: false, format: { protocol: 'hls', mime_type: 'audio/mp4' } },
    ];
    const picked = selectPreferredTranscodings(transcodings, 'auto', false, 3);
    expect(picked.length).toBe(3);
    expect(new Set(picked.map((p) => p.url)).size).toBe(3); // без дублей
    expect(picked[0].url).toBe(selectPreferredTranscoding(transcodings, 'auto', false)?.url);

    // лимит соблюдается
    expect(selectPreferredTranscodings(transcodings, 'auto', false, 2)).toHaveLength(2);

    // progressive-приоритет: первым идёт progressive
    expect(selectPreferredTranscodings(transcodings, 'progressive', false, 3)[0].format.protocol).toBe('progressive');

    // пустой вход → пустой массив
    expect(selectPreferredTranscodings([], 'auto', false, 3)).toEqual([]);
  });

  it('downsamples waveform amplitudes into requested bar count normalized [0.08, 1]', () => {
    const samples = [0, 50, 100, 50, 25, 75, 100, 10];
    const bars = downsampleWaveform(samples, 4);
    expect(bars).toHaveLength(4);
    expect(bars.every((v) => v >= 0.08 && v <= 1)).toBe(true);
    expect(bars[1]).toBeCloseTo(0.75, 2);
  });

  it('formats durations, compact numbers, and artwork URLs cleanly', () => {
    expect(formatDuration(194000)).toBe('3:14');
    expect(formatDuration(3665000)).toBe('1:01:05');
    expect(formatCompactNumber(18420).replace(/\u00A0|\u202F/g, ' ')).toBe('18,4 тыс.');
    expect(formatCompactNumber(2000000).replace(/\u00A0|\u202F/g, ' ')).toBe('2 млн');
    expect(getHighResArtwork('https://i1.sndcdn.com/artworks-abc-large.jpg')).toBe(
      'https://i1.sndcdn.com/artworks-abc-t500x500.jpg'
    );
    expect(getHighResArtwork('https://i1.sndcdn.com/artworks-abc-t300x300.jpg')).toBe(
      'https://i1.sndcdn.com/artworks-abc-t500x500.jpg'
    );
    expect(getHighResArtwork('https://i1.sndcdn.com/artworks-abc-large.jpg', null, 300)).toBe(
      'https://i1.sndcdn.com/artworks-abc-t300x300.jpg'
    );
    expect(getHighResArtwork('https://i1.sndcdn.com/artworks-abc-t500x500.png', null, 300)).toBe(
      'https://i1.sndcdn.com/artworks-abc-t300x300.png'
    );
    // Аватары не переписываем: API-URL отдаётся как есть, чтобы не получить 404
    expect(getHighResArtwork('https://i1.sndcdn.com/avatars-abc-t500x500.jpg', null, 300)).toBe(
      'https://i1.sndcdn.com/avatars-abc-t500x500.jpg'
    );
    expect(getHighResArtwork('https://i1.sndcdn.com/avatars-abc-large.jpg')).toBe(
      'https://i1.sndcdn.com/avatars-abc-large.jpg'
    );
    expect(formatHistoryDate(Date.now())).toBe('сейчас');
    expect(formatHistoryDate(new Date(Date.now() - 10 * 60_000).toISOString())).toContain('минут назад');
  });
});
