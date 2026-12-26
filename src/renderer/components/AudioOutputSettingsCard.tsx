/**
 * Карточка «Устройство вывода звука» для «Настройки → Воспроизведение».
 *
 * - список: «По умолчанию (системное)» + найденные enumerateDevices({ kind: 'audiooutput' });
 * - выбор применяется сразу (onSelect → сохранение + engine.setOutputDevice);
 * - без постоянного доступа к микрофону: пока разрешение не выдано, метки и deviceId
 *   пустые — такие строки нерабочие (иначе активными казались бы все сразу).
 *   Кнопка «Показать названия устройств» на долю секунды запрашивает аудио-доступ
 *   (getUserMedia{audio}, запись не ведётся) — после этого Chromium отдаёт метки;
 * - список обновляется по devicechange; исчезновение выбранного устройства
 *   обрабатывает App.tsx (возврат на «По умолчанию» + ненавязчивое уведомление).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Speaker, Tag } from 'lucide-react';
import { t } from '../../i18n';
import { cleanAudioOutputLabel, enumerateAudioOutputs, type AudioOutputDevice } from '../services/audioOutput';
import { Tooltip } from './Tooltip';
import { Dropdown, type DropdownOption } from './Dropdown';

export interface AudioOutputSettingsCardProps {
  /** Текущее значение настройки (deviceId); undefined — «По умолчанию (системное)». */
  deviceId?: string;
  /** Сохранить выбор; undefined — вернуться на системное умолчание. */
  onSelect: (deviceId: string | undefined) => void;
  accent: string;
}

const labelFor = (device: AudioOutputDevice, index: number): string => {
  if (device.isDefault) return t('settings.audioOutputDefault');
  const cleaned = cleanAudioOutputLabel(device.label);
  return cleaned || t('settings.audioOutputDeviceNumbered', { n: index });
};

export const AudioOutputSettingsCard: React.FC<AudioOutputSettingsCardProps> = ({
  deviceId,
  onSelect,
  accent,
}) => {
  const [devices, setDevices] = useState<AudioOutputDevice[]>([
    { deviceId: '', label: '', isDefault: true },
  ]);
  const [labelsHidden, setLabelsHidden] = useState(false);
  const [supported, setSupported] = useState(true);
  const [namesError, setNamesError] = useState(false);
  const [namesBusy, setNamesBusy] = useState(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const refresh = useCallback(() => {
    void enumerateAudioOutputs().then((result) => {
      if (!aliveRef.current) return;
      setDevices(result.devices);
      setLabelsHidden(result.labelsHidden);
      setSupported(result.supported);
    });
  }, []);

  useEffect(() => {
    refresh();
    const mediaDevices = navigator.mediaDevices;
    if (mediaDevices && typeof mediaDevices.addEventListener === 'function') {
      mediaDevices.addEventListener('devicechange', refresh);
      return () => mediaDevices.removeEventListener('devicechange', refresh);
    }
    return undefined;
  }, [refresh]);

  /** Единственный путь к названиям: на долю секунды просим аудио (без захвата записей). */
  const showNames = useCallback(async () => {
    setNamesBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) track.stop();
      // Chromium иногда выдаёт метки не в том же тике — даём ему короткий фору.
      await new Promise((resolve) => setTimeout(resolve, 150));
      refresh();
      setNamesError(false);
    } catch {
      setNamesError(true);
    } finally {
      if (aliveRef.current) setNamesBusy(false);
    }
  }, [refresh]);

  const selected = deviceId ?? '';

  // Один дропдаун: «По умолчанию» первым; скрытые устройства — задизейбленные
  // пункты с номером (без deviceId их не выбрать и не различить по-другому).
  // Пропавшее выбранное устройство показываем словами, а не пустотой.
  const options: DropdownOption[] = [{ value: '', label: t('settings.audioOutputDefault') }];
  devices.forEach((device, index) => {
    if (device.isDefault) return;
    const unavailable = !device.deviceId;
    options.push({
      value: unavailable ? `__hidden_${index}` : device.deviceId,
      label: labelFor(device, index),
      hint: unavailable
        ? t('settings.audioOutputRowUnavailable')
        : device.label || device.deviceId || undefined,
      disabled: unavailable,
    });
  });
  if (deviceId && !options.some((option) => option.value === deviceId)) {
    options.splice(1, 0, { value: deviceId, label: t('settings.audioOutputMissing'), disabled: true });
  }

  return (
    <section className="glass rounded-[var(--radius-panel)] overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="glass-inset w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
            style={{ color: accent }}
          >
            <Speaker className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <Tooltip label={t('settings.audioOutputTitle')} className="w-full min-w-0"><h2 className="text-[15px] font-bold text-zinc-100 truncate">{t('settings.audioOutputTitle')}</h2></Tooltip>
            <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{t('settings.audioOutputSub')}</p>
          </div>
        </div>
      </div>

      <div className="px-5 py-4">
        {!supported ? (
          <p className="text-[12px] leading-snug text-[color:var(--text-muted)]">{t('settings.audioOutputUnsupported')}</p>
        ) : (
          <Dropdown
            value={selected}
            ariaLabel={t('settings.audioOutputTitle')}
            className="w-full"
            options={options}
            onChange={(v) => onSelect(v === '' ? undefined : v)}
          />
        )}
        {supported && labelsHidden && (
          <div className="mt-2.5">
            <button
              type="button"
              onClick={() => void showNames()}
              disabled={namesBusy}
              className="h-8 px-3 rounded-lg border inline-flex items-center gap-2 text-[11px] font-semibold transition hover:brightness-110 disabled:opacity-60 disabled:cursor-wait"
              style={{
                borderColor: `color-mix(in srgb, ${accent} 45%, transparent)`,
                background: `color-mix(in srgb, ${accent} 14%, transparent)`,
                color: '#fff',
              }}
            >
              <Tag className="w-3.5 h-3.5" aria-hidden="true" style={{ color: accent }} />
              {t('settings.audioOutputShowNames')}
            </button>
            {!namesError ? (
              <p className="mt-1.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{t('settings.audioOutputLabelsHint')}</p>
            ) : (
              <p className="mt-1.5 text-[11px] leading-snug text-rose-300">{t('settings.audioOutputShowNamesFailed')}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
