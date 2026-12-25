import React, { useEffect, useRef } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { t } from '../../i18n';

interface InfiniteScrollSentinelProps {
  hasMore: boolean;
  loading?: boolean;
  onLoadMore: () => void;
  label?: string;
  /** Последняя подгрузка завершилась ошибкой: автозагрузка останавливается, показывается «Повторить». */
  failed?: boolean;
}

export const InfiniteScrollSentinel: React.FC<InfiniteScrollSentinelProps> = ({
  hasMore,
  loading = false,
  onLoadMore,
  label = t('main.sentinelLoadMore'),
  failed = false,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onLoadMore);
  callbackRef.current = onLoadMore;

  useEffect(() => {
    // После ошибки автоматическая подгрузка больше не срабатывает — иначе цикл «упал → снова полез».
    if (!hasMore || loading || failed) return;
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          callbackRef.current();
        }
      },
      { rootMargin: '280px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loading, failed]);

  if (!hasMore) return null;

  return (
    <div ref={ref} className="flex justify-center py-4">
      <button
        type="button"
        onClick={onLoadMore}
        disabled={loading}
        className="h-9 px-5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] text-xs font-medium text-zinc-200 flex items-center gap-2 cursor-pointer disabled:opacity-60"
      >
        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin wc-accent-text" /> : failed ? <RotateCcw className="w-3.5 h-3.5" /> : null}
        {loading ? t('main.sentinelLoading') : failed ? t('common.retry') : label}
      </button>
    </div>
  );
};
