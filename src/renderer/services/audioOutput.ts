/**
 * Выбор устройства вывода звука.
 *
 * Правила (требование владельца):
 * - без запроса доступа к микрофону: enumerateDevices возвращает audiooutput-устройства;
 *   без разрешения метки пустые — показываем «Устройство N» и поясняем, почему;
 * - выбор применяется сразу (setSinkId) во всех режимах движка
 *   (прямой <audio>, Web Audio MediaElementSource, демо-синтезатор);
 * - если выбранное устройство пропало — возвращаемся на «По умолчанию (системное)»
 *   (решение принимает не этот модуль, а вызывающий код — см. App.tsx), обратно
 *   автоматически НЕ переключаем даже если устройство вернулось;
 * - список обновляется по событию devicechange (подписка — в UI/App).
 *
 * Модуль намеренно без React — логику можно проверять в юнит-тестах.
 */

export interface AudioOutputDevice {
  /** Пустая строка — «по умолчанию (системное)». */
  deviceId: string;
  /** Название из системы; пусто, если названия скрыты разрешением → «Устройство N». */
  label: string;
  /** true для элемента «По умолчанию (системное)». */
  isDefault: boolean;
}

export interface AudioOutputEnumeration {
  devices: AudioOutputDevice[];
  /** true — хотя бы у одного устройства нет метки: названия скрыты (нет разрешения). */
  labelsHidden: boolean;
  /** false — navigator.mediaDevices недоступен (напр. вне Electron/Chrome). */
  supported: boolean;
}

interface MediaDevicesLike {
  enumerateDevices(): Promise<Array<Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>>>;
}

const getMediaDevices = (): MediaDevicesLike | null => {
  try {
    const devices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (devices && typeof devices.enumerateDevices === 'function') return devices as MediaDevicesLike;
    return null;
  } catch {
    return null;
  }
};

const DEFAULT_DEVICE_IDS = new Set(['default', 'communications']);

/**
 * Перечисляет устройства вывода. Элемент «По умолчанию (системное)» всегда первый
 * с deviceId '' — его выбирает setSinkId('') (спецификация: пустая строка = системное умолчание).
 */
export async function enumerateAudioOutputs(): Promise<AudioOutputEnumeration> {
  const mediaDevices = getMediaDevices();
  if (!mediaDevices) return { devices: [], labelsHidden: true, supported: false };
  let raw: Array<Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>>;
  try {
    raw = await mediaDevices.enumerateDevices();
  } catch {
    return { devices: [], labelsHidden: true, supported: true };
  }
  const outputs = raw.filter((device) => device.kind === 'audiooutput');
  const physicalRaw = outputs.filter((device) => !DEFAULT_DEVICE_IDS.has(device.deviceId));
  // Без разрешения Chromium отдаёт не только пустые метки, но и пустые deviceId —
  // тогда и устройство не выбрать, и сравнение даёт ложные «совпадения».
  const labelsHidden =
    outputs.some((device) => !device.label) ||
    (physicalRaw.length > 0 && physicalRaw.every((device) => !device.deviceId));
  const physical = outputs.filter((device) => !DEFAULT_DEVICE_IDS.has(device.deviceId));
  const devices: AudioOutputDevice[] = [
    { deviceId: '', label: '', isDefault: true },
    ...physical.map((device) => ({
      deviceId: device.deviceId,
      label: device.label ?? '',
      isDefault: false,
    })),
  ];
  return { devices, labelsHidden, supported: true };
}

/**
 * Подпись устройства для списка: убирает сырые идентификаторы вида (08bb:2902)
 * и лишние пробелы. Сам идентификатор остаётся только в подсказке (hint в UI).
 */
export function cleanAudioOutputLabel(label: string): string {
  return label
    .replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '')
    .replace(/\s*[\(\[]\s*[0-9a-fA-F]{2,4}(?::[0-9a-zA-Z]{1,8}){1,3}\s*[\)\]]/g, '')
    .replace(/\s+[0-9a-fA-F]{3,4}:[0-9a-fA-F]{2,4}\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s,;:]+$/, '')
    .trim();
}

/** true — выбранное (непустое) устройство отсутствует в актуальном списке вывода. */
export function isSelectionMissing(
  selectedId: string | undefined,
  outputs: AudioOutputDevice[],
): boolean {
  if (!selectedId) return false;
  return !outputs.some((device) => !device.isDefault && device.deviceId === selectedId);
}

/**
 * Может ли этот Chromium выбирать устройство для AudioContext (Chrome 110+).
 * Дешёвый статический чек — нужен движку ДО создания графа Web Audio.
 */
export function audioContextSinkSupported(): boolean {
  try {
    return typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
  } catch {
    return false;
  }
}

export interface SinkApplyTarget {
  setSinkId?: (sinkId: string) => unknown;
}

/**
 * Применяет setSinkId к медиаэлементам. Возвращает число успешно применённых целей;
 * ошибки отдельных целей проглатываются (элемент мог маршрутизироваться через Web Audio).
 */
export async function applySinkToElements(
  targets: SinkApplyTarget[],
  sinkId: string,
): Promise<number> {
  let applied = 0;
  for (const target of targets) {
    const setter = target.setSinkId;
    if (typeof setter !== 'function') continue;
    try {
      await Promise.resolve(setter.call(target, sinkId));
      applied += 1;
    } catch {
      // Элемент, выведенный через AudioContext.destination, управляется через AudioContext — это ожидаемо
    }
  }
  return applied;
}

interface AudioContextSinkLike {
  setSinkId?: (sinkId: string) => Promise<void> | void;
}

/** true — AudioContext умеет выбирать устройство вывода (Chrome 110+ / Chromium в Electron ≥ 33). */
export function canSetAudioContextSink(ctx: unknown): boolean {
  const candidate = ctx as AudioContextSinkLike | null | undefined;
  return Boolean(candidate && typeof candidate.setSinkId === 'function');
}

/**
 * setSinkId на AudioContext. Возвращает true, если API доступен и не бросил синхронно
 * (асинхронные ошибки только логируются: невалидное устройство не роняем воспроизведение).
 */
export function applySinkToAudioContext(ctx: unknown, sinkId: string): boolean {
  if (!canSetAudioContextSink(ctx)) return false;
  try {
    const result = (ctx as Required<AudioContextSinkLike>).setSinkId(sinkId);
    void Promise.resolve(result).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}
