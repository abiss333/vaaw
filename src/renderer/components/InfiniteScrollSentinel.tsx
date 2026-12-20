import React, { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { t } from '../../i18n';

interface InfiniteScrollSentinelProps {
  hasMore: boolean;
  loading?: boolean;
  onLoadMore: () => void;
  label?: string;
}

export const InfiniteScrollSentinel: React.FC<InfiniteScrollSentinelProps> = ({
  hasMore,
  loading = false,
  onLoadMore,
  label = t('main.sentinelLoadMore'),
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onLoadMore);
  callbackRef.current = onLoadMore;

  useEffect(() => {
    if (!hasMore || loading) return;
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
  }, [hasMore, loading]);

  if (!hasMore) return null;

  return (
    <div ref={ref} className="flex justify-center py-4">
      <button
        type="button"
        onClick={onLoadMore}
        disabled={loading}
        className="h-9 px-5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] text-xs font-medium text-zinc-200 flex items-center gap-2 cursor-pointer disabled:opacity-60"
      >
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin wc-accent-text" />}
        {loading ? t('main.sentinelLoading') : label}
      </button>
    </div>
  );
};
