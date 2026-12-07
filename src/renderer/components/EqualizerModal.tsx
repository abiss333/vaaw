import React, { useEffect } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  clampEqualizerBands,
  EQUALIZER_BANDS,
  EQUALIZER_PRESETS,
  getEqualizerPreset,
} from '../../shared/equalizer';
import type { EqualizerSettings } from '../../shared/types';

interface EqualizerModalProps {
  open: boolean;
  value: EqualizerSettings;
  onChange: (next: EqualizerSettings, persist?: boolean) => void;
  onClose: () => void;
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
  if (!open) return null;

  const bands = clampEqualizerBands(value.bands);
  const activePreset = getEqualizerPreset(value.presetId);

  const handleToggleEnabled = () => {
    onChange(
      {
        ...value,
        enabled: !value.enabled,
        bands,
      },
      true
    );
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = getEqualizerPreset(presetId);
    if (!preset) return;
    onChange(
      {
        enabled: true,
        presetId: preset.id,
        bands: [...preset.bands],
      },
      true
    );
  };

  const handleBandInput = (index: number, db: number, persist: boolean) => {
    const nextBands = [...bands];
    nextBands[index] = Math.round(Math.max(-12, Math.min(12, db)) * 10) / 10;
    onChange(
      {
        enabled: true,
        presetId: 'custom',
        bands: nextBands,
      },
      persist
    );
  };

  const handleReset = () => {
    onChange(
      {
        ...value,
        presetId: 'flat',
        bands: [...EQUALIZER_PRESETS[0].bands],
      },
      true
    );
  };

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="app-dialog w-full max-w-2xl rounded-3xl bg-[#111119] border border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center border transition ${
                value.enabled
                  ? 'wc-accent-pill'
                  : 'bg-white/[0.05] border-white/10 text-zinc-400'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Эквалайзер</h2>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-300">
                  {activePreset ? activePreset.name : 'Свой пресет'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                {activePreset?.description || 'Индивидуальная настройка частотных полос (-12 … +12 дБ)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleToggleEnabled}
              className={`h-8 px-3 rounded-full text-xs font-semibold border transition cursor-pointer flex items-center gap-2 ${
                value.enabled
                  ? 'wc-accent-btn wc-accent-border text-white'
                  : 'bg-white/[0.05] border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${value.enabled ? 'bg-white' : 'bg-zinc-500'}`}
              />
              {value.enabled ? 'Включён' : 'Выключен'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Закрыть эквалайзер"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {/* Genre Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Пресеты
              </span>
              <button
                type="button"
                onClick={handleReset}
                className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Сбросить
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {EQUALIZER_PRESETS.map((preset) => {
                const isSelected = value.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`h-8 px-3 rounded-xl text-xs font-medium border transition cursor-pointer ${
                      isSelected
                        ? 'wc-accent-pill'
                        : 'bg-white/[0.04] border-white/[0.07] text-zinc-300 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
              {value.presetId === 'custom' && (
                <span className="h-8 px-3 rounded-xl text-xs font-medium border bg-indigo-500/20 border-indigo-400/40 text-indigo-200 flex items-center">
                  Свой пресет
                </span>
              )}
            </div>
          </div>

          {/* 10-band Vertical Sliders */}
          <div className="p-4 rounded-2xl bg-black/30 border border-white/[0.06]">
            <div className="grid grid-cols-10 gap-1.5 items-center">
              {EQUALIZER_BANDS.map((meta, idx) => {
                const db = bands[idx] ?? 0;
                const formatted = db > 0 ? `+${db}` : `${db}`;
                return (
                  <div key={meta.freq} className="flex flex-col items-center gap-2">
                    <span
                      className={`text-[10px] tabular-nums font-medium ${
                        !value.enabled
                          ? 'text-zinc-600'
                          : db > 0
                            ? 'wc-accent-light'
                            : db < 0
                              ? 'text-sky-400'
                              : 'text-zinc-400'
                      }`}
                    >
                      {formatted}
                    </span>

                    <div className="relative flex items-center justify-center py-1">
                      <div className="pointer-events-none absolute left-1 right-1 top-1/2 h-px bg-white/10" />
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={db}
                        disabled={!value.enabled}
                        onDoubleClick={() => handleBandInput(idx, 0, true)}
                        onChange={(e) => handleBandInput(idx, Number(e.target.value), true)}
                        onMouseUp={(e) =>
                          handleBandInput(idx, Number((e.target as HTMLInputElement).value), true)
                        }
                        onTouchEnd={(e) =>
                          handleBandInput(idx, Number((e.target as HTMLInputElement).value), true)
                        }
                        onKeyUp={(e) =>
                          handleBandInput(idx, Number((e.target as HTMLInputElement).value), true)
                        }
                        className="eq-vertical-slider"
                        aria-label={`${meta.label} Hz`}
                      />
                    </div>

                    <span className="text-[11px] font-medium text-zinc-400 tabular-nums">
                      {meta.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
