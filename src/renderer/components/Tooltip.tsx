import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { computeAnchoredPosition, rectInViewportSpace } from '../utils/viewportAnchor';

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

const MAX_WIDTH = 240;
const TOOLTIP_OFFSET = 8;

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
 * Единая подсказка Driftune (блок F): портал + общий viewport-anchor механизм —
 * подсказка всегда целиком в окне: у верхнего края переворачивается вниз,
 * у боковых краёв прижимается с отступом 8px. Появляется при наведении и при фокусе
 * с клавиатуры, скрывается при уходе указателя/фокуса и по Esc.
 * Не занимает места в макете (fixed в portal, pointer-events: none).
 */
export const Tooltip: React.FC<TooltipProps> = ({ label, children, side = 'top', align = 'center', forceOpen = false, className }) => {
  const id = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(activeTooltipId);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // Портал доступен только после монтирования на клиенте: серверный рендер
  // (renderToString в тестах под jsdom) порталы не поддерживает даже при наличии document.
  const [clientMounted, setClientMounted] = useState(false);
  useEffect(() => {
    setClientMounted(true);
  }, []);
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

  // Позиция — из общего механизма (utils/viewportAnchor): якорь в координатах окна,
  // переворот у краёв и кламп с отступом 8px. Замер до отрисовки (layout effect).
  useLayoutEffect(() => {
    if (!visible) {
      setPos(null);
      return;
    }
    const measure = () => {
      const tip = tipRef.current;
      const root = rootRef.current;
      if (!tip || !root) return;
      const rootRect = rectInViewportSpace(root);
      // Медиа-плеер: подсказка крепится к верхней границе контейнера-разделителя
      // (data-tooltip-anchor-top) — полностью над ним, а не «вполовину внутри» бара.
      const containerEl = root.closest('[data-tooltip-anchor-top]') as HTMLElement | null;
      const anchor = containerEl
        ? { ...rootRect, top: rectInViewportSpace(containerEl).top, height: rectInViewportSpace(containerEl).height }
        : rootRect;
      const computed = computeAnchoredPosition(
        anchor,
        { width: tip.offsetWidth, height: tip.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        { preferred: side === 'top' ? 'above' : 'below', align, offset: TOOLTIP_OFFSET, margin: 8 }
      );
      setPos((prev) =>
        prev && Math.abs(prev.left - computed.left) < 0.5 && Math.abs(prev.top - computed.top) < 0.5
          ? prev
          : { left: computed.left, top: computed.top }
      );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [visible, label, align, side]);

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

  const tip = (
        <span
          role="tooltip"
          id={id}
          aria-hidden={!visible}
          ref={tipRef}
          style={{
            position: 'fixed',
            left: pos?.left ?? -9999,
            top: pos?.top ?? -9999,
            maxWidth: MAX_WIDTH,
            visibility: visible ? 'visible' : 'hidden',
          }}
          className={`pointer-events-none fixed z-[80] w-max whitespace-normal break-words rounded-lg glass-strong px-2.5 py-1.5 text-[11px] font-medium leading-snug text-zinc-100 text-center shadow-xl transition-opacity duration-150 ${visible ? 'opacity-100' : 'opacity-0'}`}
        >
          {label}
        </span>
  );
  return (
    <span className={`relative inline-flex ${className ?? ''}`} data-tooltip-root="" ref={rootRef}>
      {child}
      {clientMounted && typeof document !== 'undefined' && document.body ? createPortal(tip, document.body) : tip}
    </span>
  );
};

/**
 * Подсказка только для обрезанного текста: обёртка Tooltip появляется лишь
 * когда содержимое ребёнка реально не помещается (scrollWidth > clientWidth).
 * Без переполнения ребёнок рендерится как есть — без лишней обёртки.
 * Ребёнок должен принимать ref (хост-элементы и forwardRef-компоненты).
 */
export const OverflowTooltip: React.FC<{
  label?: string | null;
  className?: string;
  children: React.ReactElement;
}> = ({ label, className, children }) => {
  const childRef = useRef<HTMLElement | null>(null);
  const [overflow, setOverflow] = useState(false);

  const measure = useCallback(() => {
    const el = childRef.current;
    setOverflow(Boolean(label) && !!el && el.scrollWidth > el.clientWidth + 1);
  }, [label]);

  useLayoutEffect(measure);

  useEffect(() => {
    const el = childRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  const child = React.Children.only(children) as React.ReactElement<Record<string, unknown>>;
  const assignRef = (node: HTMLElement | null) => {
    childRef.current = node;
    const prevRef = (child as unknown as { ref?: unknown }).ref;
    if (typeof prevRef === 'function') {
      (prevRef as (instance: HTMLElement | null) => void)(node);
    } else if (prevRef && typeof prevRef === 'object') {
      (prevRef as React.MutableRefObject<HTMLElement | null>).current = node;
    }
  };
  const measured = React.cloneElement(child, { ref: assignRef } as Record<string, unknown>);

  if (!overflow || !label) return measured;
  return (
    <Tooltip label={label} className={className}>
      {measured}
    </Tooltip>
  );
};
