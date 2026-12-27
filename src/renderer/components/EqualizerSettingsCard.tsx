/**
 * Карточка «Эквалайзер» для «Настройки → Воспроизведение».
 *
 * - 10 полос 32 Гц–16 кГц, шаг 0.5 дБ, диапазон −12…+12 дБ;
 * - пресеты из shared/equalizer; движение любого ползунка переключает
 *   пресет на «Свои настройки» и включает эквалайзер;
 * - кривая отклика считается тем же математическим путём, что слышит ухо
 *   (computeEqualizerResponse), и рисуется заново при каждой правке;
 * - выбор сохраняется сразу (onChange → сохранение настроек + engine).
 */
import React, { useMemo } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { t } from '../../i18n';
import type { EqualizerSettings } from '../../shared/types';
import {
  EQUALIZER_BANDS,
  EQUALIZER_CUSTOM_PRESET_ID,
  EQUALIZER_PRESETS,
  clampEqualizerBands,
  computeEqualizerResponse,
} from '../../shared/equalizer';
import { Card, Row } from './SectionCard';
import { Toggle } from './Toggle';

export interface EqualizerSettingsCardProps {
  settings: EqualizerSettings;
  onChange: (next: EqualizerSettings) => void;
  accent: string;
}

const presetNameKey = (presetId: string): string => `settings.equalizerPreset${presetId[0]?.toUpperCase() ?? ''}${presetId.slice(1)}`;
const presetDescKey = (presetId: string): string => `${presetNameKey(presetId)}Desc`;

export const EqualizerSettingsCard: React.FC<EqualizerSettingsCardProps> = ({ settings, onChange, accent }) => {
  const bands = clampEqualizerBands(settings.bands);
  const enabled = settings.enabled === true;
  const isCustom = settings.presetId === EQUALIZER_CUSTOM_PRESET_ID;

  const curve = useMemo(() => {
    const { db } = computeEqualizerResponse(bands, enabled);
    const width = 100;
    const height = 32;
    const points = db
      .map((value, i) => {
        const x = (i / (db.length - 1)) * width;
        const clamped = Math.max(-12, Math.min(12, value));
        const y = height / 2 - (clamped / 12) * (height / 2 - 1);
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');
    return { points, width, height };
    // bands пересоздаётся каждый рендер из clamp; зависимость по значениям ниже не нужна для кривой вне настроек.
  }, [bands, enabled]);

  const applyBand = (index: number, value: number) => {
    const next = [...bands];
    next[index] = value;
    onChange({ enabled: true, presetId: EQUALIZER_CUSTOM_PRESET_ID, bands: next });
  };

  const applyPreset = (presetId: string) => {
    const preset = EQUALIZER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({ enabled: true, presetId, bands: [...preset.bands] });
  };

  const activePreset = EQUALIZER_PRESETS.find((p) => p.id === settings.presetId);

  return (
    <Card title={t('settings.equalizerTitle')} Icon={SlidersHorizontal} accent={accent}>
      <Row title={t('settings.equalizerTitle')} sub={t('settings.equalizerSub')}>
        <Toggle
          on={enabled}
          onChange={(v) => onChange({ ...settings, enabled: v, bands })}
          label={t('settings.equalizerTitle')}
          accent={accent}
        />
      </Row>
      <div className="px-4 py-3 flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('settings.equalizerPresetsAria')}>
          {EQUALIZER_PRESETS.map((preset) => {
            const active = !isCustom && settings.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(preset.id)}
                className="h-7 px-2.5 rounded-full text-[11px] font-semibold transition cursor-pointer"
                style={
                  active
                    ? { backgroundColor: accent, color: 'var(--on-accent)' }
                    : { backgroundColor: 'rgba(255,255,255,0.06)', color: 'var(--text-secondary)' }
                }
              >
                {t(presetNameKey(preset.id))}
              </button>
            );
          })}
          {isCustom && (
            <span
              className="h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center"
              style={{ backgroundColor: accent, color: 'var(--on-accent)' }}
              aria-current="true"
            >
              {t('settings.equalizerCustom')}
            </span>
          )}
        </div>
        <p className="text-[11px] leading-snug text-[color:var(--text-muted)]">
          {isCustom ? t('settings.equalizerCustomDesc') : activePreset ? t(presetDescKey(activePreset.id)) : ''}
        </p>
        <svg
          viewBox={`0 0 ${curve.width} ${curve.height}`}
          className="w-full h-16 rounded-xl"
          style={{ backgroundColor: 'rgba(255,255,255,0.04)' }}
          aria-hidden="true"
          preserveAspectRatio="none"
        >
          <line x1="0" x2={curve.width} y1={curve.height / 2} y2={curve.height / 2} stroke="rgba(255,255,255,0.14)" strokeWidth="0.3" />
          <polyline points={curve.points} fill="none" stroke={accent} strokeWidth="0.8" strokeLinejoin="round" />
        </svg>
        <div className={`flex flex-col gap-1 ${enabled ? '' : 'opacity-50'}`}>
          {EQUALIZER_BANDS.map((meta, index) => {
            const value = bands[index] ?? 0;
            return (
              <div key={meta.freq} className="flex items-center gap-3">
                <span className="w-9 text-right text-[11px] tabular-nums text-[color:var(--text-secondary)]">{meta.label}</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={value}
                  onChange={(e) => applyBand(index, Number(e.target.value))}
                  aria-label={t('settings.equalizerBandAria', { freq: meta.label })}
                  className="wc-range flex-1"
                  style={{
                    background: `linear-gradient(90deg, var(--wc-accent) ${((value + 12) / 24) * 100}%, color-mix(in srgb, #000 22%, transparent) ${((value + 12) / 24) * 100}%)`,
                  }}
                />
                <span className="w-12 text-[11px] tabular-nums text-zinc-300">
                  {value > 0 ? `+${value}` : value}
                  {` ${t('settings.equalizerDb')}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
};
