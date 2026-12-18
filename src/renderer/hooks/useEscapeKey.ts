import { useEffect, useRef } from 'react';

/**
 * Глобальный обработчик Escape: вызывает onEscape, пока active=true.
 * Слушатель один (capture-фаза), обработчик всегда свежий через ref —
 * не пересоздаётся на каждый рендер родителя.
 */
export function useEscapeKey(onEscape: () => void, active = true): void {
  const handlerRef = useRef(onEscape);
  handlerRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      handlerRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);
}
