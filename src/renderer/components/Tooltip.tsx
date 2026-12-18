import React, { useId, useState } from 'react';

export interface TooltipProps {
  /** Текст подсказки (на русском для кнопок Driftune). */
  label: string;
  /** Единственная интерактивная обёртка — обычно иконка-кнопка. */
  children: React.ReactElement;
  /** Позиция относительно элемента: сверху (по умолчанию) или снизу. */
  side?: 'top' | 'bottom';
  /** Горизонтальное выравнивание относительно элемента. При крае окна используйте start/end. */
  align?: 'start' | 'center' | 'end';
  /** Принудительно показать подсказку (для галереи компонентов и скриншотов без мыши). */
  forceOpen?: boolean;
}

const alignClass = { start: 'left-0', center: 'left-1/2 -translate-x-1/2', end: 'right-0' } as const;
const sideClass = { top: 'bottom-full mb-2', bottom: 'top-full mt-2' } as const;

interface DescribedChildProps {
  'aria-describedby'?: string;
  onMouseEnter?: (e: React.MouseEvent) => void;
  onMouseLeave?: (e: React.MouseEvent) => void;
  onFocus?: (e: React.FocusEvent) => void;
  onBlur?: (e: React.FocusEvent) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
}

/**
 * Единая подсказка Driftune: появляется рядом со своей кнопкой при наведении и при фокусе с клавиатуры,
 * скрывается при уходе указателя/фокуса и по Esc. Не занимает места в макете (absolute, pointer-events: none).
 */
export const Tooltip: React.FC<TooltipProps> = ({ label, children, side = 'top', align = 'center', forceOpen = false }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const visible = forceOpen || open;

  const child = React.cloneElement(children as React.ReactElement<DescribedChildProps>, {
    'aria-describedby': id,
    onMouseEnter: (event: React.MouseEvent) => {
      setOpen(true);
      (children.props as DescribedChildProps).onMouseEnter?.(event);
    },
    onMouseLeave: (event: React.MouseEvent) => {
      setOpen(false);
      (children.props as DescribedChildProps).onMouseLeave?.(event);
    },
    onFocus: (event: React.FocusEvent) => {
      setOpen(true);
      (children.props as DescribedChildProps).onFocus?.(event);
    },
    onBlur: (event: React.FocusEvent) => {
      setOpen(false);
      (children.props as DescribedChildProps).onBlur?.(event);
    },
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
      (children.props as DescribedChildProps).onKeyDown?.(event);
    },
  });

  return (
    <span className="relative inline-flex" data-tooltip-root="">
      {child}
      <span
        role="tooltip"
        id={id}
        aria-hidden={!visible}
        className={`pointer-events-none absolute z-[80] whitespace-nowrap rounded-lg border border-white/12 bg-[#15151d] px-2.5 py-1.5 text-[11px] font-medium text-zinc-100 shadow-xl transition-opacity duration-150 ${sideClass[side]} ${alignClass[align]} ${visible ? 'opacity-100' : 'opacity-0'}`}
      >
        {label}
      </span>
    </span>
  );
};
