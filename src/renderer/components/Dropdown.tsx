import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

/**
 * Единый выпадающий список приложения (вместо нативных select):
 * тёмное меню на токенах темы, портал в body, позиционирование у краёв окна,
 * клавиатура (стрелки/Home/End/Enter/Esc/буквенный переход), aria listbox/option.
 */
export interface DropdownOption {
  value: string;
  label: string;
  /** Подсказка при наведении (например, сырой идентификатор устройства). */
  hint?: string;
  disabled?: boolean;
}

export interface DropdownProps {
  value: string;
  options: readonly DropdownOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  /** Дополнительные классы триггера (ширина, высота). */
  className?: string;
}

export interface DropdownRect { left: number; top: number; bottom: number; width: number }
export interface DropdownViewport { width: number; height: number }

/** Позиция меню: под триггером, при нехватке места — над ним; края прижаты к окну. */
export function computeDropdownPosition(
  rect: DropdownRect,
  viewport: DropdownViewport,
  menuHeight: number,
  menuWidth: number,
): { left: number; top: number; width: number; placement: 'below' | 'above' } {
  const margin = 8;
  const width = Math.max(120, Math.min(menuWidth, viewport.width - margin * 2));
  const left = Math.max(margin, Math.min(rect.left, viewport.width - margin - width));
  const belowTop = rect.bottom + 6;
  const aboveTop = rect.top - 6 - menuHeight;
  const placement = belowTop + menuHeight <= viewport.height - margin || aboveTop < margin ? 'below' : 'above';
  const top = placement === 'below'
    ? Math.min(belowTop, Math.max(margin, viewport.height - margin - menuHeight))
    : Math.max(margin, aboveTop);
  return { left, top, width, placement };
}

/** Следующий доступный индекс от current в направлении dir (шаг ±1), без зацикливания. */
export function nextEnabledIndex(options: readonly DropdownOption[], current: number, dir: 1 | -1): number {
  for (let i = current + dir; i >= 0 && i < options.length; i += dir) {
    if (!options[i].disabled) return i;
  }
  return -1;
}

const firstEnabledIndex = (options: readonly DropdownOption[]): number =>
  options.findIndex((option) => !option.disabled);
const lastEnabledIndex = (options: readonly DropdownOption[]): number => {
  for (let i = options.length - 1; i >= 0; i -= 1) {
    if (!options[i].disabled) return i;
  }
  return -1;
};

export const Dropdown: React.FC<DropdownProps> = ({ value, options, onChange, ariaLabel, className }) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const typeaheadRef = useRef<{ buffer: string; at: number }>({ buffer: '', at: 0 });

  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const positionMenu = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuHeight = Math.min(options.length * 36 + 16, 272);
    const pos = computeDropdownPosition(
      { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width },
      { width: window.innerWidth, height: window.innerHeight },
      menuHeight,
      rect.width,
    );
    setMenuStyle({
      position: 'fixed',
      left: pos.left,
      top: pos.top,
      width: pos.width,
      zIndex: 300,
    });
  }, [options.length]);

  useLayoutEffect(() => {
    if (open) positionMenu();
  }, [open, positionMenu]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onResize = () => positionMenu();
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, positionMenu]);

  const focusOption = useCallback((index: number) => {
    setActiveIndex(index);
    optionRefs.current[index]?.focus({ preventScroll: true });
    optionRefs.current[index]?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  const openMenu = useCallback(() => {
    setOpen(true);
    const initial = selectedIndex >= 0 && !options[selectedIndex].disabled
      ? selectedIndex
      : firstEnabledIndex(options);
    setActiveIndex(initial);
    // Фокус ставим после рендера меню.
    window.setTimeout(() => {
      if (initial >= 0) focusOption(initial);
    }, 0);
  }, [options, selectedIndex, focusOption]);

  const closeMenu = useCallback((refocusTrigger: boolean) => {
    setOpen(false);
    setActiveIndex(-1);
    if (refocusTrigger) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const selectIndex = useCallback((index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    closeMenu(true);
  }, [options, onChange, closeMenu]);

  const handleMenuKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const dir = event.key === 'ArrowDown' ? 1 : -1;
      const at = activeIndex >= 0 ? activeIndex : (dir === 1 ? -1 : options.length);
      const next = nextEnabledIndex(options, at, dir);
      if (next >= 0) focusOption(next);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      const first = firstEnabledIndex(options);
      if (first >= 0) focusOption(first);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      const last = lastEnabledIndex(options);
      if (last >= 0) focusOption(last);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (activeIndex >= 0) selectIndex(activeIndex);
      return;
    }
    if (event.key === 'Tab') {
      closeMenu(false);
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const state = typeaheadRef.current;
      if (now - state.at > 600) state.buffer = '';
      state.buffer += event.key.toLowerCase();
      state.at = now;
      const start = activeIndex >= 0 ? activeIndex + 1 : 0;
      for (let step = 0; step < options.length; step += 1) {
        const index = (start + step) % options.length;
        const option = options[index];
        if (!option.disabled && option.label.trim().toLowerCase().startsWith(state.buffer)) {
          event.preventDefault();
          focusOption(index);
          return;
        }
      }
    }
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent) => {
    if (open) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu();
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className={`glass-inset flex h-[2.25rem] items-center justify-between gap-2 rounded-xl px-3 text-left text-[12px] font-medium text-zinc-100 outline-none cursor-pointer wc-accent-focus ${className ?? ''}`}
      >
        <span className="min-w-0 truncate">{selected?.label ?? ''}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          aria-label={ariaLabel}
          onKeyDown={handleMenuKeyDown}
          className="glass-strong max-h-64 overflow-y-auto rounded-xl p-1.5 shadow-2xl outline-none"
          style={menuStyle}
        >
          {options.map((option, index) => {
            const isSelected = index === selectedIndex;
            const isActive = index === activeIndex;
            return (
              <button
                key={`${option.value}-${index}`}
                ref={(el) => { optionRefs.current[index] = el; }}
                type="button"
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                disabled={option.disabled}
                title={option.hint}
                tabIndex={-1}
                onMouseEnter={() => { if (!option.disabled) setActiveIndex(index); }}
                onClick={() => selectIndex(index)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] leading-tight outline-none ${
                  isActive && !option.disabled ? 'wc-accent-focus' : ''
                } ${option.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'}`}
                style={
                  isSelected
                    ? { background: 'color-mix(in srgb, var(--wc-accent) 20%, transparent)', color: '#fff' }
                    : { color: isActive && !option.disabled ? '#fff' : '#d4d4d8' }
                }
              >
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {isSelected && <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--wc-accent)' }} aria-hidden="true" />}
              </button>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
};
