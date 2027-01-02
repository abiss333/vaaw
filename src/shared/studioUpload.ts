/**
 * Локальная подготовка файла к загрузке в Студии (только тестовая сборка):
 * проверка аудио по сигнатуре (magic bytes), теги чипами, черновик формы,
 * математика квадратного кадрирования обложки.
 *
 * Сетевых запросов здесь нет: отправка файла на SoundCloud появится после
 * того, как владелец снимет реальные запросы официальной страницы в DevTools.
 * Этот модуль — только чистая локальная логика, без IO и без DOM.
 */

export type DetectedAudioKind = 'mp3' | 'wav' | 'aiff' | 'm4a' | 'ogg' | 'flac' | 'aac';

/** Подписи брендов mp4-контейнера, которые считаем аудио (m4a/mp4). */
const M4A_BRANDS = new Set([
  'M4A ',
  'M4B ',
  'M4P ',
  'M4V ',
  'mp41',
  'mp42',
  'mp4v',
  'isom',
  'iso2',
  'iso5',
  'iso6',
  'avc1',
  'dash',
]);

function hasAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    const code = bytes[offset + i];
    if (code === undefined) break;
    out += String.fromCharCode(code);
  }
  return out;
}

/**
 * Определяет формат аудио по первым байтам файла. Расширению имени не верим:
 * текстовый файл «a.mp3» сигнатуры не имеет и получает null.
 */
export function detectAudioSignature(bytes: Uint8Array): DetectedAudioKind | null {
  if (bytes.length < 2) return null;

  // ADTS (AAC): 12 бит синхронизации 0xFFF, слой всегда «00» → (b1 & 0xF6) === 0xF0.
  // Проверяем до MP3: кадр FF FB (MPEG-1 Layer III) под ADTS не попадает (0xF2).
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return 'aac';

  // MP3: ID3-тег или 11 бит синхронизации кадра с допустимыми версией и слоем.
  if (hasAscii(bytes, 0, 'ID3')) return 'mp3';
  if (
    bytes[0] === 0xff &&
    (bytes[1] & 0xe0) === 0xe0 &&
    ((bytes[1] >> 3) & 0x03) !== 0x01 &&
    ((bytes[1] >> 1) & 0x03) !== 0x00
  ) {
    return 'mp3';
  }

  // WAV: RIFF....WAVE. AIFF: FORM....AIFF/AIFC.
  if (hasAscii(bytes, 0, 'RIFF') && hasAscii(bytes, 8, 'WAVE')) return 'wav';
  if (hasAscii(bytes, 0, 'FORM') && (hasAscii(bytes, 8, 'AIFF') || hasAscii(bytes, 8, 'AIFC'))) return 'aiff';

  // MP4/M4A: размер бокса (4) + 'ftyp' + major brand (8..12).
  if (hasAscii(bytes, 4, 'ftyp') && M4A_BRANDS.has(asciiAt(bytes, 8, 4))) return 'm4a';

  if (hasAscii(bytes, 0, 'OggS')) return 'ogg';
  if (hasAscii(bytes, 0, 'fLaC')) return 'flac';

  return null;
}

/** Человекочитаемый размер файла в единицах локали: «512 Б», «12,4 МБ». */
export function formatUploadFileSize(bytes: number, intlLocale: string): string {
  const units: Array<{ unit: string; size: number }> = [
    { unit: 'byte', size: 1 },
    { unit: 'kilobyte', size: 1024 },
    { unit: 'megabyte', size: 1024 ** 2 },
    { unit: 'gigabyte', size: 1024 ** 3 },
    { unit: 'terabyte', size: 1024 ** 4 },
  ];
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  let chosen = units[0];
  for (const candidate of units) {
    if (safe >= candidate.size) chosen = candidate;
  }
  const value = safe / chosen.size;
  return new Intl.NumberFormat(intlLocale, {
    style: 'unit',
    unit: chosen.unit,
    unitDisplay: 'narrow',
    maximumFractionDigits: value >= 100 ? 0 : 1,
  }).format(value);
}

/** Разбивает введённый текст тегов по запятым, точкам с запятой и переводам строки. */
export function splitTagInput(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

/**
 * Добавляет теги из введённого текста к списку чипов: пустые отбрасываются,
 * дубли (без учёта регистра) не повторяются, порядок существующих сохраняется.
 */
export function addTags(existing: readonly string[], raw: string): string[] {
  const out = [...existing];
  const seen = new Set(out.map((tag) => tag.toLocaleLowerCase()));
  for (const tag of splitTagInput(raw)) {
    const key = tag.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(tag);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Черновик формы (без файла и обложки — их из браузера не восстановить) */
/* ------------------------------------------------------------------ */

export type UploadAccess = 'private' | 'public';

export interface UploadDraft {
  title: string;
  artist: string;
  genre: string;
  tags: string[];
  description: string;
  access: UploadAccess;
}

export const UPLOAD_DRAFT_STORAGE_KEY = 'driftune.uploadDraft.v1';

export const EMPTY_UPLOAD_DRAFT: UploadDraft = {
  title: '',
  artist: '',
  genre: '',
  tags: [],
  description: '',
  access: 'private',
};

const DRAFT_LIMITS = { title: 500, artist: 500, genre: 200, description: 5000, tags: 50, tag: 200 } as const;

function draftString(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.slice(0, limit) : '';
}

/** Разбирает сохранённый черновик; мусор и отсутствующие поля превращает в безопасные значения. */
export function parseUploadDraft(text: string | null): UploadDraft | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const tags = Array.isArray(obj.tags)
    ? obj.tags
        .filter((tag): tag is string => typeof tag === 'string')
        .map((tag) => tag.trim().slice(0, DRAFT_LIMITS.tag))
        .filter((tag) => tag.length > 0)
        .slice(0, DRAFT_LIMITS.tags)
    : [];
  return {
    title: draftString(obj.title, DRAFT_LIMITS.title),
    artist: draftString(obj.artist, DRAFT_LIMITS.artist),
    genre: draftString(obj.genre, DRAFT_LIMITS.genre),
    tags,
    description: draftString(obj.description, DRAFT_LIMITS.description),
    access: obj.access === 'public' ? 'public' : 'private',
  };
}

export function serializeUploadDraft(draft: UploadDraft): string {
  return JSON.stringify(draft);
}

/* ------------------------------------------------------------------ */
/* Математика квадратного кадрирования (как в редакторе аватарки)      */
/* ------------------------------------------------------------------ */

export interface CoverMetrics {
  /** Полный масштаб отрисовки: cover-fit × zoom. */
  scale: number;
  scaledW: number;
  scaledH: number;
  /** Максимальное смещение панорамы по каждой оси (картинка всегда покрывает кадр). */
  maxX: number;
  maxY: number;
}

export function computeCoverMetrics(
  imgW: number,
  imgH: number,
  frameW: number,
  frameH: number,
  zoom: number,
): CoverMetrics | null {
  if (!(imgW > 0) || !(imgH > 0) || !(frameW > 0) || !(frameH > 0) || !(zoom > 0)) return null;
  const base = Math.max(frameW / imgW, frameH / imgH);
  const scale = base * zoom;
  const scaledW = imgW * scale;
  const scaledH = imgH * scale;
  return {
    scale,
    scaledW,
    scaledH,
    maxX: Math.max(0, (scaledW - frameW) / 2),
    maxY: Math.max(0, (scaledH - frameH) / 2),
  };
}

export function clampCoverPan(pan: { x: number; y: number }, metrics: CoverMetrics): { x: number; y: number } {
  const x = Math.max(-metrics.maxX, Math.min(metrics.maxX, pan.x));
  const y = Math.max(-metrics.maxY, Math.min(metrics.maxY, pan.y));
  // Нормализуем -0: у кадра без запаса по оси граница равна нулю с минусом.
  return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y };
}
