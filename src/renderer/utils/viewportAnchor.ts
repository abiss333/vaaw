import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

/**
 * Единый механизм позиционирования popover-панелей и тултипов (блок F):
 * панель всегда целиком внутри окна — при нехватке места сверху она переворачивается вниз,
 * у краёв окна — прижимается к границе с отступом. Никаких per-component фиксов:
 * все потребители зовут computeAnchoredPosition (через useAnchoredPanel или напрямую).
 */

export interface AnchorRectLike {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface PanelSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export type AnchorSide = 'above' | 'below';
export type AnchorAlign = 'start' | 'center' | 'end';

export interface AnchoredPosition {
  left: number;
  top: number;
  side: AnchorSide;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/**
 * Чистая геометрия: позиция панели (fixed, px окна) относительно якоря.
 * 1) предпочитаемая сторона, если панель помещается целиком (с отступом margin);
 * 2) иначе противоположная, если помещается она;
 * 3) иначе сторона с бо́льшим свободным местом; итог в любом случае клампится в окно.
 * Панель больше окна целиком не помещается нигде — её прижимают к margin сверху/слева.
 */
export function computeAnchoredPosition(
  anchor: AnchorRectLike,
  panel: PanelSize,
  viewport: ViewportSize,
  opts: { preferred?: AnchorSide; align?: AnchorAlign; offset?: number; margin?: number } = {}
): AnchoredPosition {
  const preferred = opts.preferred ?? 'below';
  const align = opts.align ?? 'start';
  const offset = opts.offset ?? 8;
  const margin = opts.margin ?? 8;
  const { width: vw, height: vh } = viewport;

  const aboveTop = anchor.top - offset - panel.height;
  const belowTop = anchor.top + anchor.height + offset;
  const fitsAbove = aboveTop >= margin;
  const fitsBelow = belowTop + panel.height <= vh - margin;

  let side: AnchorSide;
  if (preferred === 'above' && fitsAbove) side = 'above';
  else if (preferred === 'below' && fitsBelow) side = 'below';
  else if (fitsBelow) side = 'below';
  else if (fitsAbove) side = 'above';
  else {
    const spaceAbove = anchor.top - margin;
    const spaceBelow = vh - margin - (anchor.top + anchor.height);
    side = spaceAbove >= spaceBelow ? 'above' : 'below';
  }

  const top = clamp(side === 'above' ? aboveTop : belowTop, margin, Math.max(margin, vh - margin - panel.height));

  let left: number;
  if (align === 'start') left = anchor.left;
  else if (align === 'end') left = anchor.left + anchor.width - panel.width;
  else left = anchor.left + anchor.width / 2 - panel.width / 2;
  left = clamp(left, margin, Math.max(margin, vw - margin - panel.width));

  return { left, top, side };
}

/**
 * Прямоугольник элемента в координатах окна (без CSS zoom оболочки приложения):
 * getBoundingClientRect отдаёт zoom-значения, offsetWidth — layout-значения;
 * их отношение и есть масштаб интерфейса. Так fixed-панели в portal (вне zoom-оболочки)
 * позиционируются точно и при uiScale ≠ 1.
 */
export function rectInViewportSpace(el: HTMLElement): AnchorRectLike {
  const rect = el.getBoundingClientRect();
  const zoom = el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1;
  const z = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  return { top: rect.top / z, left: rect.left / z, width: rect.width / z, height: rect.height / z };
}

export interface AnchoredPanelOptions {
  preferred?: AnchorSide;
  align?: AnchorAlign;
  offset?: number;
  margin?: number;
}

/**
 * Хук панели: потребитель рендерит панель через portal (fixed) и применяет returned style.
 * Замер — в useLayoutEffect при открытии: якорь в пространстве окна, размер панели — offset*.
 * До первого замера панель не должна быть видна: возвращаем undefined только когда закрыто.
 */
export function useAnchoredPanel<T extends HTMLElement = HTMLDivElement>(
  anchorRef: RefObject<HTMLElement>,
  open: boolean,
  opts: AnchoredPanelOptions = {}
): { panelRef: RefObject<T>; style: CSSProperties | undefined } {
  const panelRef = useRef<T>(null);
  const [style, setStyle] = useState<CSSProperties | undefined>(undefined);
  const { preferred, align, offset, margin } = opts;

  useLayoutEffect(() => {
    if (!open) {
      setStyle(undefined);
      return;
    }
    const anchorEl = anchorRef.current;
    const panelEl = panelRef.current;
    if (!anchorEl || !panelEl) return;
    const anchor = rectInViewportSpace(anchorEl);
    const pos = computeAnchoredPosition(
      anchor,
      { width: panelEl.offsetWidth, height: panelEl.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      { preferred, align, offset, margin }
    );
    setStyle({ position: 'fixed', left: pos.left, top: pos.top, margin: 0 });
  }, [open, anchorRef, preferred, align, offset, margin]);

  return { panelRef, style };
}
