/**
 * Логика выбора устройства вывода звука (Задача 3).
 * enumerateDevices/setSinkId подменяются — реальные устройства не нужны.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applySinkToAudioContext,
  applySinkToElements,
  audioContextSinkSupported,
  enumerateAudioOutputs,
  isSelectionMissing,
  type SinkApplyTarget,
} from '../src/renderer/services/audioOutput';

const mediaDevicesOf = (devices: Array<{ deviceId: string; kind: string; label: string }>) => ({
  mediaDevices: {
    enumerateDevices: vi.fn(async () => [...devices]),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('enumerateAudioOutputs', () => {
  it('всегда первый элемент — «По умолчанию (системное)» с пустым deviceId', async () => {
    vi.stubGlobal('navigator', mediaDevicesOf([
      { deviceId: 'default', kind: 'audiooutput', label: 'Speakers (Realtek)' },
      { deviceId: 'dev-headphones', kind: 'audiooutput', label: 'Headphones (USB)' },
      { deviceId: 'mic-1', kind: 'audioinput', label: 'Microphone' },
    ]));
    const result = await enumerateAudioOutputs();
    expect(result.supported).toBe(true);
    expect(result.devices[0]).toEqual({ deviceId: '', label: '', isDefault: true });
    // audioinput исключён; «default» не дублируется физическим устройством
    expect(result.devices.map((d) => d.deviceId)).toEqual(['', 'dev-headphones']);
  });

  it('без разрешения метки пустые → labelsHidden, устройства остаются в порядке выдачи', async () => {
    vi.stubGlobal('navigator', mediaDevicesOf([
      { deviceId: 'default', kind: 'audiooutput', label: '' },
      { deviceId: 'dev-a', kind: 'audiooutput', label: '' },
      { deviceId: 'dev-b', kind: 'audiooutput', label: '' },
    ]));
    const result = await enumerateAudioOutputs();
    expect(result.labelsHidden).toBe(true);
    expect(result.devices.map((d) => d.deviceId)).toEqual(['', 'dev-a', 'dev-b']);
    expect(result.devices.every((d) => d.isDefault === (d.deviceId === ''))).toBe(true);
  });

  it('пустые deviceId при скрытых метках → labelsHidden тоже true', async () => {
    vi.stubGlobal('navigator', mediaDevicesOf([
      { deviceId: 'default', kind: 'audiooutput', label: '' },
      { deviceId: '', kind: 'audiooutput', label: '' },
      { deviceId: '', kind: 'audiooutput', label: '' },
    ]));
    const result = await enumerateAudioOutputs();
    expect(result.labelsHidden).toBe(true);
    expect(result.devices).toHaveLength(3);
  });

  it('devicechange/ошибки enumerateDevices не роняют приложение', async () => {
    vi.stubGlobal('navigator', {
      mediaDevices: {
        enumerateDevices: vi.fn(async () => {
          throw new Error('denied');
        }),
      },
    });
    const result = await enumerateAudioOutputs();
    expect(result.supported).toBe(true);
    expect(result.devices).toEqual([]);
    // при исключении список пуст, воспроизведение не падает
    expect(result.labelsHidden).toBe(true);
  });

  it('без mediaDevices (вне браузера) → supported: false, список пуст', async () => {
    vi.stubGlobal('navigator', {});
    const result = await enumerateAudioOutputs();
    expect(result.supported).toBe(false);
    expect(result.devices).toEqual([]);
  });
});

describe('isSelectionMissing', () => {
  const outputs = [
    { deviceId: '', label: '', isDefault: true },
    { deviceId: 'dev-a', label: 'A', isDefault: false },
  ];

  it('пустое (системное) устройство никогда не «пропадает»', () => {
    expect(isSelectionMissing(undefined, outputs)).toBe(false);
  });

  it('обнаруживает исчезновение выбранного устройства', () => {
    expect(isSelectionMissing('dev-a', outputs)).toBe(false);
    expect(isSelectionMissing('dev-gone', outputs)).toBe(true);
    expect(isSelectionMissing('dev-gone', [outputs[0]])).toBe(true);
  });
});

describe('applySinkToElements', () => {
  it('вызывает setSinkId(\'\') для возврата на системное умолчание', async () => {
    const calls: string[] = [];
    const target: SinkApplyTarget = { setSinkId: (id: string) => { calls.push(id); } };
    const applied = await applySinkToElements([target], '');
    expect(applied).toBe(1);
    expect(calls).toEqual(['']);
  });

  it('ошибка одного элемента не мешает остальным', async () => {
    const good = vi.fn(async () => undefined);
    const bad: SinkApplyTarget = { setSinkId: () => { throw new Error('bad sink'); } };
    const applied = await applySinkToElements([bad, { setSinkId: good }], 'dev-a');
    expect(applied).toBe(1);
    expect(good).toHaveBeenCalledWith('dev-a');
  });

  it('элементы без setSinkId пропускаются', async () => {
    expect(await applySinkToElements([{}], 'dev-a')).toBe(0);
  });
});

describe('applySinkToAudioContext', () => {
  it('undefined-контекст → false', () => {
    expect(applySinkToAudioContext(undefined, '')).toBe(false);
  });

  it('контекст без setSinkId → false, ничего не бросает', () => {
    expect(applySinkToAudioContext({}, 'dev-a')).toBe(false);
  });

  it('контекст с setSinkId → true и sink применён', () => {
    const setSinkId = vi.fn(async () => undefined);
    expect(applySinkToAudioContext({ setSinkId }, 'dev-a')).toBe(true);
    expect(setSinkId).toHaveBeenCalledWith('dev-a');
  });

  it('синхронное исключение setSinkId → false', () => {
    const setSinkId = vi.fn(() => {
      throw new Error('unsupported');
    });
    expect(applySinkToAudioContext({ setSinkId }, 'dev-a')).toBe(false);
  });
});

describe('audioContextSinkSupported', () => {
  it('возвращает boolean и не падает без AudioContext', () => {
    expect(typeof audioContextSinkSupported()).toBe('boolean');
  });
});
