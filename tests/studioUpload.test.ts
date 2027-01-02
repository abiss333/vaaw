/**
 * Локальная логика Студии (shared/studioUpload): сигнатуры аудио, теги,
 * черновик формы, математика кадрирования обложки. Сети здесь нет —
 * проверяются только чистые функции подготовки файла.
 */
import { describe, expect, it } from 'vitest';
import {
  addTags,
  clampCoverPan,
  computeCoverMetrics,
  detectAudioSignature,
  formatUploadFileSize,
  parseUploadDraft,
  serializeUploadDraft,
  splitTagInput,
  EMPTY_UPLOAD_DRAFT,
  type UploadDraft,
} from '../src/shared/studioUpload';

const bytes = (...head: Array<number | string>): Uint8Array => {
  const out: number[] = [];
  for (const part of head) {
    if (typeof part === 'string') for (const ch of part) out.push(ch.charCodeAt(0));
    else out.push(part);
  }
  return Uint8Array.from(out);
};

describe('detectAudioSignature', () => {
  it('MP3 по ID3 и по.sync кадра', () => {
    expect(detectAudioSignature(bytes('ID3', 4, 0, 0, 0))).toBe('mp3');
    expect(detectAudioSignature(bytes(0xff, 0xfb, 0x90, 0))).toBe('mp3');
    expect(detectAudioSignature(bytes(0xff, 0xf3, 0x00, 0))).toBe('mp3');
  });

  it('ADTS/AAC не путается с MP3', () => {
    expect(detectAudioSignature(bytes(0xff, 0xf1, 0x50, 0x80))).toBe('aac');
    expect(detectAudioSignature(bytes(0xff, 0xf9, 0x50, 0x80))).toBe('aac');
  });

  it('WAV и AIFF по RIFF/FORM', () => {
    expect(detectAudioSignature(bytes('RIFF', 0, 0, 0, 0, 'WAVE'))).toBe('wav');
    expect(detectAudioSignature(bytes('FORM', 0, 0, 0, 0, 'AIFF'))).toBe('aiff');
    expect(detectAudioSignature(bytes('FORM', 0, 0, 0, 0, 'AIFC'))).toBe('aiff');
  });

  it('M4A по ftyp brand', () => {
    expect(detectAudioSignature(bytes(0, 0, 0, 24, 'ftyp', 'M4A ', 0, 0))).toBe('m4a');
    expect(detectAudioSignature(bytes(0, 0, 0, 24, 'ftyp', 'isom', 0, 0))).toBe('m4a');
    expect(detectAudioSignature(bytes(0, 0, 0, 24, 'ftyp', 'xxxx'))).toBeNull();
  });

  it('Ogg и FLAC', () => {
    expect(detectAudioSignature(bytes('OggS', 0, 2, 0))).toBe('ogg');
    expect(detectAudioSignature(bytes('fLaC', 0, 0, 0, 34))).toBe('flac');
  });

  it('текст под видом mp3 и прочий мусор — null', () => {
    expect(detectAudioSignature(bytes('{"title":"x"}'))).toBeNull();
    expect(detectAudioSignature(bytes(0x25, 0x50, 0x44, 0x46))).toBeNull(); // %PDF
    expect(detectAudioSignature(bytes())).toBeNull();
    expect(detectAudioSignature(bytes(0xff))).toBeNull();
  });
});

describe('formatUploadFileSize', () => {
  it('байты, килобайты, мегабайты и гигабайты', () => {
    expect(formatUploadFileSize(512, 'en-US')).toContain('512');
    expect(formatUploadFileSize(1024, 'en-US')).toMatch(/1\s*kb/i);
    expect(formatUploadFileSize(12.4 * 1024 * 1024, 'en-US')).toMatch(/12(\.|,)4\s*MB/);
    expect(formatUploadFileSize(2 * 1024 ** 3, 'en-US')).toMatch(/2\s*GB/);
  });

  it('ноль и мусор не падают', () => {
    expect(formatUploadFileSize(0, 'en-US')).toContain('0');
    expect(formatUploadFileSize(Number.NaN, 'en-US')).toContain('0');
  });
});

describe('теги чипами', () => {
  it('splitTagInput режет по запятым, точкам с запятой и переносам', () => {
    expect(splitTagInput(' house, deep; chill\nwave ,, ')).toEqual(['house', 'deep', 'chill', 'wave']);
    expect(splitTagInput('')).toEqual([]);
  });

  it('addTags тримит и не дублирует без учёта регистра', () => {
    expect(addTags([], 'House')).toEqual(['House']);
    expect(addTags(['House'], 'house, HOUSE , deep')).toEqual(['House', 'deep']);
    expect(addTags(['a'], '  ')).toEqual(['a']);
  });
});

describe('черновик формы', () => {
  const draft: UploadDraft = {
    title: 'Ночной город',
    artist: 'Drift',
    genre: 'Electronic',
    tags: ['house', 'night'],
    description: 'Черновой текст',
    access: 'public',
  };

  it('round-trip serialize → parse', () => {
    expect(parseUploadDraft(serializeUploadDraft(draft))).toEqual(draft);
    expect(parseUploadDraft(serializeUploadDraft(EMPTY_UPLOAD_DRAFT))).toEqual(EMPTY_UPLOAD_DRAFT);
  });

  it('мусорный JSON и не-объект → null', () => {
    expect(parseUploadDraft(null)).toBeNull();
    expect(parseUploadDraft('')).toBeNull();
    expect(parseUploadDraft('{broken')).toBeNull();
    expect(parseUploadDraft('[1,2]')).toBeNull();
    expect(parseUploadDraft('"str"')).toBeNull();
  });

  it('битые поля чинятся: доступ только private/public, теги — строки', () => {
    const parsed = parseUploadDraft(JSON.stringify({ title: 42, access: 'weird', tags: ['ok', 7, '', null] }));
    expect(parsed).toEqual({ ...EMPTY_UPLOAD_DRAFT, tags: ['ok'] });
  });
});

describe('кадрирование обложки', () => {
  it('cover-fit: маленькая картинка увеличивается до покрытия квадрата', () => {
    const m = computeCoverMetrics(100, 50, 1000, 1000, 1);
    expect(m).not.toBeNull();
    expect(m!.scaledH).toBeCloseTo(1000);
    expect(m!.scaledW).toBeCloseTo(2000);
    expect(m!.maxX).toBeCloseTo(500);
    expect(m!.maxY).toBeCloseTo(0);
  });

  it('zoom увеличивает и пределы панорамы', () => {
    const m1 = computeCoverMetrics(1000, 1000, 1000, 1000, 1)!;
    const m2 = computeCoverMetrics(1000, 1000, 1000, 1000, 2)!;
    expect(m1.maxX).toBe(0);
    expect(m2.maxX).toBeCloseTo(500);
  });

  it('clampCoverPan не выпускает картинку за края кадра', () => {
    const m = computeCoverMetrics(2000, 1000, 1000, 1000, 1)!;
    expect(clampCoverPan({ x: 99999, y: -99999 }, m)).toEqual({ x: 500, y: 0 });
    expect(clampCoverPan({ x: 1, y: 1 }, m)).toEqual({ x: 1, y: 0 });
  });

  it('нулевые размеры → null', () => {
    expect(computeCoverMetrics(0, 100, 100, 100, 1)).toBeNull();
    expect(computeCoverMetrics(100, 100, 100, 100, 0)).toBeNull();
  });
});
