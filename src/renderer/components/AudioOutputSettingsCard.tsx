/**
 * Карточка «Устройство вывода звука» для «Настройки → Воспроизведение».
 *
 * - список: «По умолчанию (системное)» + найденные enumerateDevices({ kind: 'audiooutput' });
 * - выбор применяется сразу (onSelect → сохранение + engine.setOutputDevice);
 * - без запроса доступа к микрофону: без разрешения метки скрыты — показываем
 *   «Устройство N» с пояснением (доступ к микрофону НЕ запрашивается);
 * - список обновляется по devicechange; исчезновение выбранного устройства
 *   обрабатывает App.tsx (возврат на «По умолчанию» + ненавязчивое уведомление).
 */
import React, { useEffect, useState } from 'react';
import { Check, Speaker } from 'lucide-react';
import { t } from '../../i18n';
import { enumerateAudioOutputs, type AudioOutputDevice } from '../services/audioOutput';

export interface AudioOutputSettingsCardProps {
  /** Текущее значение настройки (deviceId); undefined — «По умолчанию (системное)». */
  deviceId?: string;
  /** Сохранить выбор; undefined — вернуться на системное умолчание. */
  onSelect: (deviceId: string | undefined) => void;
  accent: string;
}

const labelFor = (device: AudioOutputDevice, index: number): string => {
  if (device.isDefault) return t('settings.audioOutputDefault');
  return device.label || t('settings.audioOutputDeviceNumbered', { n: index });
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

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void enumerateAudioOutputs().then((result) => {
        if (!alive) return;
        setDevices(result.devices);
        setLabelsHidden(result.labelsHidden);
        setSupported(result.supported);
      });
    };
    refresh();
    const mediaDevices = navigator.mediaDevices;
    if (mediaDevices && typeof mediaDevices.addEventListener === 'function') {
      mediaDevices.addEventListener('devicechange', refresh);
      return () => {
        alive = false;
        mediaDevices.removeEventListener('devicechange', refresh);
      };
    }
    return () => {
      alive = false;
    };
  }, []);

  const selected = deviceId ?? '';

  return (
    <section className="rounded-2xl border border-white/[0.06] bg-[var(--bg-elevated)] overflow-hidden">
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: `color-mix(in srgb, ${accent} 16%, transparent)`, color: accent }}
          >
            <Speaker className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-zinc-100 truncate" title={t('settings.audioOutputTitle')}>{t('settings.audioOutputTitle')}</h2>
            <p className="mt-0.5 text-[11px] leading-snug text-[color:var(--text-muted)]">{t('settings.audioOutputSub')}</p>
          </div>
        </div>
      </div>

      <div className="px-5 py-4">
        {!supported ? (
          <p className="text-[12px] leading-snug text-[color:var(--text-muted)]">{t('settings.audioOutputUnsupported')}</p>
        ) : (
          <div role="radiogroup" aria-label={t('settings.audioOutputTitle')} className="grid grid-cols-1 gap-1.5">
            {devices.map((device, index) => {
              const value = device.isDefault ? undefined : device.deviceId;
              const active = (device.isDefault ? '' : device.deviceId) === selected;
              const label = labelFor(device, index);
              return (
                <button
                  key={device.isDefault ? '__default__' : device.deviceId}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onSelect(value)}
                  className="h-10 px-3 rounded-xl flex items-center justify-between gap-3 text-[12px] font-semibold transition cursor-pointer border text-left"
                  style={
                    active
                      ? {
                          borderColor: `color-mix(in srgb, ${accent} 45%, transparent)`,
                          background: `color-mix(in srgb, ${accent} 13%, transparent)`,
                          color: '#fff',
                        }
                      : { borderColor: 'rgba(255,255,255,0.06)', color: '#a1a1aa', background: 'transparent' }
                  }
                >
                  <span className="truncate" title={label}>{label}</span>
                  {active && <Check className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
        {supported && labelsHidden && (
          <p className="mt-2.5 text-[11px] leading-snug text-[color:var(--text-muted)]">
            {t('settings.audioOutputLabelsHint')}
          </p>
        )}
      </div>
    </section>
  );
};
