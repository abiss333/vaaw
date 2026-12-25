import { Clock, X } from 'lucide-react';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

interface Props {
  recents: string[];
  /** Запустить поиск по недавнему запросу. */
  onSelect: (query: string) => void;
  /** Убрать запрос из списка (крестиком). */
  onRemove: (query: string) => void;
  onClose: () => void;
}

/** Выпадающий список «Недавно искали» в строке поиска (показывается при пустом запросе). */
export function RecentSearches({ recents, onSelect, onRemove, onClose }: Props) {
  if (recents.length === 0) return null;
  return (
    <div
      role="listbox"
      aria-label={t('main.recentSearchesAria')}
      className="wc-anim-menu absolute top-full mt-2 left-0 right-0 rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] shadow-2xl p-1.5 z-[80]"
      onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
    >
      <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[color:var(--text-muted)]">{t('main.recentSearchesAria')}</p>
      {recents.map((query) => (
        <div key={query} className="group flex w-full items-center gap-1 rounded-xl hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] focus-within:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)]">
          <button
            type="button"
            role="option"
            aria-selected="false"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelect(query)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl p-2 text-left cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 shrink-0 text-[color:var(--text-muted)]" aria-hidden="true" />
            <Tooltip label={query} className="w-full min-w-0"><span className="truncate text-xs text-zinc-100">{query}</span></Tooltip>
          </button>
          <Tooltip label={t('main.removeRecentTitle')}><button
            type="button"
            aria-label={t('main.removeRecentAria', { query })}
           
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onRemove(query)}
            className="mr-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[color:var(--text-muted)] opacity-70 hover:opacity-100 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_17%,transparent)] transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button></Tooltip>
        </div>
      ))}
    </div>
  );
}
