import React from 'react';

export interface ToggleProps {
  on: boolean;
  onChange: (v: boolean) => void;
  /** Доступное имя переключателя (русское), обязательно — это единственная подпись. */
  label: string;
  /** Акцентный цвет активного состояния. */
  accent: string;
  disabled?: boolean;
}

/**
 * Единый переключатель (switch) приложения. Используется в настройках и в галерее.
 * Состояние только визуальное — влияние на поток звука/сети определяет вызывающий код.
 */
export const Toggle: React.FC<ToggleProps> = ({ on, onChange, label, accent, disabled = false }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!on)}
    className="relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
    style={{ background: on ? accent : 'color-mix(in srgb, var(--text-muted) 38%, transparent)' }}
  >
    <span
      className="absolute top-[2px] w-5 h-5 rounded-full bg-white shadow transition-all duration-200"
      style={{ left: on ? 22 : 2 }}
    />
  </button>
);
