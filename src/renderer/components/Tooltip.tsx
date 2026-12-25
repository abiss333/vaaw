import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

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
  /** Классы внешней обёртки (span.relative). Для обрезанного текста — «w-full min-w-0» и т.п. */
  className?: string;
}

const sideClass = { top: 'bottom-full mb-2', bottom: 'top-full mt-2' } as const;
const VIEWPORT_MARGIN = 8;
const MAX_WIDTH = 240;

/**
 * Одновременно видна не более одной «живой» подсказки: при открытии одной остальные
 * интерактивные закрываются (focus одной кнопки + hover другой больше не дают наложения).
 */
const subscribers = new Set<(activeId: string | null) => void>();
let activeTooltipId: string | null = null;

function activateTooltip(id: string): void {
  if (activeTooltipId === id) return;
  activeTooltipId = id;
  subscribers.forEach((listener) => listener(id));
}

function deactivateTooltip(id: string): void {
  if (activeTooltipId !== id) return;
  activeTooltipId = null;
  subscribers.forEach((listener) => listener(null));
}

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
 * Длинные строки переносятся (max-width), горизонтальное положение отступается так,
 * чтобы подсказка не выходила за края окна; если с выбранной стороны не помещается — переворачивается.
 */
export const Tooltip: React.FC<TooltipProps> = ({ label, children, side = 'top', align = 'center', forceOpen = false, className }) => {
  const id = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(activeTooltipId);
  const [shift, setShift] = useState(0);
  const [flipped, setFlipped] = useState(false);
  // Режим «привязка к верхней границе контейнера» (медиа-плеер): подсказка
  // полностью над разделителем, а не «вполовину внутри» бара.
  // Всё считается в координатах содержащего блока (absolute), поэтому работает и под CSS zoom.
  const [anchorBottom, setAnchorBottom] = useState<number | null>(null);
  const visible = forceOpen || (open && activeId === id);

  useEffect(() => {
    const listener = (nextId: string | null) => {
      setActiveId(nextId);
      if (nextId !== id) setOpen(false);
    };
    subscribers.add(listener);
    return () => {
      subscribers.delete(listener);
      deactivateTooltip(id);
    };
  }, [id]);

  // Измеряем после рендера (но до отрисовки) и сдвигаем подсказку обратно в окно.
  useLayoutEffect(() => {
    if (!visible) {
      setShift(0);
      setFlipped(false);
      setAnchorBottom(null);
      return;
    }
    const tip = tipRef.current;
    const root = rootRef.current;
    if (!tip || !root) return;
    // Если кнопка живёт внутри контейнера с data-tooltip-anchor-top (например, медиа-плеер),
    // крепим нижний край подсказки к верхней границе разделителя: +VIEWPORT_MARGIN выше него.
    const anchorEl = root.closest('[data-tooltip-anchor-top]') as HTMLElement | null;
    setAnchorBottom(anchorEl ? root.getBoundingClientRect().bottom - anchorEl.getBoundingClientRect().top + VIEWPORT_MARGIN : null);
    const rect = tip.getBoundingClientRect();
    let nextShift = 0;
    if (rect.left < VIEWPORT_MARGIN) {
      nextShift = VIEWPORT_MARGIN - rect.left;
    } else if (rect.right > window.innerWidth - VIEWPORT_MARGIN) {
      nextShift = window.innerWidth - VIEWPORT_MARGIN - rect.right;
    }
    setShift((current) => (Math.abs(current - nextShift) > 0.5 ? nextShift : current));
    if (!flipped && !anchorEl) {
      if (side === 'top' && rect.top < VIEWPORT_MARGIN) setFlipped(true);
      else if (side === 'bottom' && rect.bottom > window.innerHeight - VIEWPORT_MARGIN) setFlipped(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, label, align, side]);

  const effectiveSide = flipped ? (side === 'top' ? 'bottom' : 'top') : side;
  const alignStyle: React.CSSProperties =
    align === 'center'
      ? { left: '50%', transform: `translateX(calc(-50% + ${shift}px))` }
      : align === 'end'
        ? { right: 0, transform: `translateX(${shift}px)` }
        : { left: 0, transform: `translateX(${shift}px)` };

  const openTooltip = () => {
    activateTooltip(id);
    setOpen(true);
  };
  const closeTooltip = () => {
    deactivateTooltip(id);
    setOpen(false);
  };

  const child = React.cloneElement(children as React.ReactElement<DescribedChildProps>, {
    'aria-describedby': id,
    onMouseEnter: (event: React.MouseEvent) => {
      openTooltip();
      (children.props as DescribedChildProps).onMouseEnter?.(event);
    },
    onMouseLeave: (event: React.MouseEvent) => {
      closeTooltip();
      (children.props as DescribedChildProps).onMouseLeave?.(event);
    },
    onFocus: (event: React.FocusEvent) => {
      openTooltip();
      (children.props as DescribedChildProps).onFocus?.(event);
    },
    onBlur: (event: React.FocusEvent) => {
      closeTooltip();
      (children.props as DescribedChildProps).onBlur?.(event);
    },
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Escape') closeTooltip();
      (children.props as DescribedChildProps).onKeyDown?.(event);
    },
  });

  return (
    <span className={`relative inline-flex ${className ?? ''}`} data-tooltip-root="" ref={rootRef}>
      {child}
      <span
        role="tooltip"
        id={id}
        aria-hidden={!visible}
        ref={tipRef}
        style={{ ...alignStyle, ...(anchorBottom !== null ? { bottom: anchorBottom, top: 'auto' } : {}), maxWidth: MAX_WIDTH }}
        className={`pointer-events-none absolute z-[80] w-max whitespace-normal break-words rounded-lg border border-white/12 bg-[#15151d] px-2.5 py-1.5 text-[11px] font-medium leading-snug text-zinc-100 text-center shadow-xl transition-opacity duration-150 ${anchorBottom !== null ? '' : sideClass[effectiveSide]} ${visible ? 'opacity-100' : 'opacity-0'}`}
      >
        {label}
      </span>
    </span>
  );
};
