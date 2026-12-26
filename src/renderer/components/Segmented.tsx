import React, { useId, useRef } from 'react';

/**
 * Единый сегментированный переключатель приложения (этап C): высота 2.25rem,
 * подложка .glass-inset, активный сегмент залит акцентом с текстом --on-accent.
 * Семантика radiogroup: стрелки/Home/End двигают выбор, roving tabindex.
 */
export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  /** Доступное имя группы (единственная подпись). */
  label: string;
  value: T;
  onChange: (next: T) => void;
  options: Array<SegmentedOption<T>>;
  disabled?: boolean;
  className?: string;
}

export const Segmented = <T extends string,>({
  label,
  value,
  onChange,
  options,
  disabled = false,
  className = '',
}: SegmentedProps<T>) => {
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const groupId = useId();

  const focusAt = (index: number) => {
    const clamped = (index + options.length) % options.length;
    onChange(options[clamped].value);
    btnRefs.current[clamped]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        focusAt(activeIndex + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        focusAt(activeIndex - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusAt(0);
        break;
      case 'End':
        event.preventDefault();
        focusAt(options.length - 1);
        break;
      default:
        break;
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      data-segmented={groupId}
      onKeyDown={onKeyDown}
      className={`glass-inset flex h-[2.25rem] gap-1 rounded-xl p-1 ${className}`}
    >
      {options.map((option, i) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={`flex-1 rounded-lg px-2 text-[12px] font-semibold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              selected
                ? 'wc-accent-bg text-[color:var(--wc-on-accent,#160b02)] shadow'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
};
