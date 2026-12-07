import React, { useEffect, useMemo } from 'react';
import { Power, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  clampEqualizerBands,
  computeEqualizerResponse,
  EQUALIZER_BANDS,
  EQUALIZER_PRESETS,
  getEqualizerPreset,
  EQ_RESPONSE_MAX_HZ,
  EQ_RESPONSE_MIN_HZ,
} from '../../shared/equalizer';
import type { EqualizerSettings } from '../../shared/types';

interface EqualizerModalProps {
  open: boolean;
  value: EqualizerSettings;
  onChange: (next: EqualizerSettings, persist?: boolean) => void;
  onClose: () => void;
}

const CHART_W = 640;
const CHART_H = 150;
const PAD_X = 6;
const PAD_Y = 14;
const DB_RANGE = 14;

function formatFreq(freq: number): string {
  return freq >= 1000 ? `${freq / 1000}k` : String(freq);
}

export const EqualizerModal: React.FC<EqualizerModalProps> = ({
  open,
  value,
  onChange,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, onClose]);

  const bands = useMemo(() => clampEqualizerBands(value.bands), [value.bands]);
  const activePreset = getEqualizerPreset(value.presetId);

  const curve = useMemo(() => {
    const { freqs, db } = computeEqualizerResponse(bands, value.enabled);
    const xFor = (freq: number) =>
      PAD_X + (Math.log(freq / EQ_RESPONSE_MIN_HZ) / Math.log(EQ_RESPONSE_MAX_HZ / EQ_RESPONSE_MIN_HZ)) * (CHART_W - PAD_X * 2);
    const yFor = (gain: number) => {
      const clamped = Math.max(-DB_RANGE, Math.min(DB_RANGE, gain));
      return PAD_Y + ((DB_RANGE - clamped) / (DB_RANGE * 2)) * (CHART_H - PAD_Y * 2);
    };
    const points = freqs.map((freq, i) => `${xFor(freq).toFixed(2)},${yFor(db[i]).toFixed(2)}`);
    const zero = yFor(0);
    return {
      line: `M${points.join(' L')}`,
      area: `M${xFor(freqs[0]).toFixed(2)},${zero.toFixed(2)} L${points.join(' L')} L${xFor(freqs[freqs.length - 1]).toFixed(2)},${zero.toFixed(2)} Z`,
      zero,
    };
  }, [bands, value.enabled]);

  if (!open) return null;

  const handleToggleEnabled = () =>
    onChange({ ...value, enabled: !value.enabled, bands }, true);

  const handleSelectPreset = (presetId: string) => {
    const preset = getEqualizerPreset(presetId);
    if (!preset) return;
    onChange({ enabled: true, presetId: preset.id, bands: [...preset.bands] }, true);
  };

  const handleBandInput = (index: number, db: number, persist: boolean) => {
    const nextBands = [...bands];
    nextBands[index] = Math.round(Math.max(-12, Math.min(12, db)) * 10) / 10;
    onChange({ enabled: true, presetId: 'custom', bands: nextBands }, persist);
  };

  const handleReset = () =>
    onChange({ ...value, presetId: 'flat', bands: [...EQUALIZER_PRESETS[0].bands] }, true);

  return (
    <div
      className="fixed inset-0 z-[210] bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Эквалайзер"
        className="app-dialog eq-dialog w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="wc-dialog-header">
          <div className="wc-dialog-title">
            <span className="wc-dialog-icon">
              <SlidersHorizontal className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2>Эквалайзер</h2>
              <p>{activePreset ? activePreset.name : 'Свой пресет'} · 10 полос</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleEnabled}
              role="switch"
              aria-checked={value.enabled}
              aria-label="Включить или выключить эквалайзер"
              className={`eq-power ${value.enabled ? 'is-on' : ''}`}
              title={value.enabled ? 'Выключить эквалайзер' : 'Включить эквалайзер'}
            >
              <Power className="w-3.5 h-3.5" />
              {value.enabled ? 'Вкл' : 'Выкл'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="wc-dialog-close"
              aria-label="Закрыть эквалайзер"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Frequency response curve */}
        <div className="eq-curve-wrap" aria-hidden="true">
          <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="eq-curve" preserveAspectRatio="none">
            <line x1={PAD_X} x2={CHART_W - PAD_X} y1={curve.zero} y2={curve.zero} className="eq-curve-zero" />
            {[32, 125, 1000, 8000].map((f) => {
              const x = PAD_X + (Math.log(f / EQ_RESPONSE_MIN_HZ) / Math.log(EQ_RESPONSE_MAX_HZ / EQ_RESPONSE_MIN_HZ)) * (CHART_W - PAD_X * 2);
              return <line key={f} x1={x} x2={x} y1={PAD_Y - 4} y2={CHART_H - PAD_Y + 4} className="eq-curve-grid" />;
            })}
            <path d={curve.area} className="eq-curve-area" />
            <path d={curve.line} className="eq-curve-line" />
          </svg>
          <div className="eq-curve-labels">
            <span>32</span><span>125</span><span>1k</span><span>8k</span><span>16k</span>
          </div>
        </div>

        {/* Presets */}
        <div className="eq-body">
          <div className="eq-section">
            <div className="eq-section-head">
              <span>Пресеты</span>
              <button type="button" onClick={handleReset} className="eq-reset">
                <RotateCcw className="w-3 h-3" /> Сбросить
              </button>
            </div>
            <div className="eq-presets">
              {EQUALIZER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  aria-pressed={value.presetId === preset.id}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`eq-preset ${value.presetId === preset.id ? 'is-active' : ''}`}
                >
                  {preset.name}
                </button>
              ))}
              {value.presetId === 'custom' && <span className="eq-preset is-custom">Свой пресет</span>}
            </div>
          </div>

          {/* 10 band sliders */}
          <div className="eq-bands" data-disabled={value.enabled ? undefined : ''}>
            {EQUALIZER_BANDS.map((meta, idx) => {
              const db = bands[idx] ?? 0;
              const formatted = `${db > 0 ? '+' : ''}${db}`;
              return (
                <div key={meta.freq} className="eq-band">
                  <span className={`eq-band-gain ${db > 0 ? 'is-boost' : db < 0 ? 'is-cut' : ''}`}>{formatted}</span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={db}
                    disabled={!value.enabled}
                    onDoubleClick={() => handleBandInput(idx, 0, true)}
                    onWheel={(event) => {
                      if (!value.enabled) return;
                      event.preventDefault();
                      handleBandInput(idx, db + (event.deltaY < 0 ? 0.5 : -0.5), true);
                    }}
                    onChange={(e) => handleBandInput(idx, Number(e.target.value), true)}
                    className="eq-vertical-slider"
                    aria-label={`Полоса ${formatFreq(meta.freq)} Гц`}
                    title={`${formatFreq(meta.freq)} Гц · двойной щелчок — сброс`}
                  />
                  <span className="eq-band-freq">{formatFreq(meta.freq)}</span>
                </div>
              );
            })}
          </div>
          <p className="eq-hint">Двойной щелчок или колесо над полосой — точная настройка. Изменения слышны сразу.</p>
        </div>
      </div>
    </div>
  );
};
