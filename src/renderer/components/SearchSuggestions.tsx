import { useEffect, useRef, useState } from 'react';
import type { SearchResultBundle, ScTrack, ScPlaylist } from '../../shared/types';
import { getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { useTrackMenu } from './TrackMenuProvider';
import { t } from '../../i18n';
import { OverflowTooltip } from './Tooltip';
interface Props {
  query: string;
  search: (query: string) => Promise<SearchResultBundle>;
  onTrack: (track: ScTrack) => void;
  onArtist: (id: number) => void;
  onPlaylist: (playlist: ScPlaylist) => void;
  onClose: () => void;
}
export function SearchSuggestions({ query, search, onTrack, onArtist, onPlaylist, onClose }: Props) {
  const trackMenu = useTrackMenu();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SearchResultBundle | null>(null);
  const cache = useRef(new Map<string, SearchResultBundle>());
  useEffect(() => {
    let cancelled = false;
    const q = query.trim(); setResult(null); setError(''); setLoading(q.length >= 2);
    if (q.length < 2) return;
    const saved = cache.current.get(q);
    if (saved) { setResult(saved); setLoading(false); return; }
    const timer = setTimeout(() => {
      void search(q).then((res) => {
        if (cache.current.size >= 20) cache.current.delete(cache.current.keys().next().value!);
        cache.current.set(q, res); if (!cancelled) setResult(res);
      }).catch(() => { if (!cancelled) setError(t('main.searchSuggestionsLoadFailed')); }).finally(() => { if (!cancelled) setLoading(false); });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, search]);
  if (query.trim().length < 2) return null;
  const rows: Array<{ key: string; title: string; subtitle?: string; image?: string | null; kind: string; action: () => void; track?: ScTrack }> = [
    ...(result?.tracks || []).slice(0, 3).map((track) => ({ key: `t${track.id}`, title: track.title, subtitle: track.user?.username, image: track.artwork_url, kind: t('main.searchKindTrack'), action: () => onTrack(track), track })),
    ...(result?.users || []).slice(0, 2).map((user) => ({ key: `u${user.id}`, title: user.username, subtitle: '', image: user.avatar_url, kind: t('main.searchKindArtist'), action: () => onArtist(user.id) })),
    ...[...(result?.albums || []), ...(result?.playlists || [])].slice(0, 2).map((playlist) => ({ key: `p${playlist.id}`, title: playlist.title, subtitle: playlist.user?.username, image: playlist.artwork_url, kind: t('main.searchKindAlbumPlaylist'), action: () => onPlaylist(playlist) })),
  ];

  return <div role="listbox" aria-label={t('main.searchSuggestionsAria')} className="wc-anim-menu absolute top-full mt-2 left-0 right-0 max-h-80 overflow-y-auto rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] shadow-2xl p-1.5 z-[80]" onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}>
    {loading && <p className="p-3 text-xs text-zinc-400">{t('main.searchingShort')}</p>}
    {error && <p className="p-3 text-xs text-rose-300">{error}</p>}
    {!loading && !error && !rows.length && <p className="p-3 text-xs text-zinc-400">{t('main.nothingFound')}</p>}
    {rows.map((row) => <button key={row.key} type="button" role="option" aria-selected="false" onMouseDown={(event) => event.preventDefault()} onContextMenu={row.track && trackMenu ? (event) => { const t = row.track; if (t && trackMenu) trackMenu.openTrackMenu(event, t); } : undefined} onClick={() => { row.action(); onClose(); }} className="flex w-full items-center gap-2 rounded-xl p-2 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] focus:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-left cursor-pointer">
      {row.image ? <ArtworkImage src={getHighResArtwork(row.image, 300)} alt="" fallbackText={row.title} className="w-8 h-8 rounded-lg" /> : <div className="w-8 h-8 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)]" />}
      <span className="min-w-0 flex-1"><OverflowTooltip label={row.title} className="w-full min-w-0"><span className="block truncate text-xs text-zinc-100">{row.title}</span></OverflowTooltip><OverflowTooltip label={row.subtitle || row.kind} className="w-full min-w-0"><span className="block truncate text-[10px] text-zinc-400">{row.subtitle || row.kind}</span></OverflowTooltip></span><span className="text-[10px] text-[color:var(--text-muted)] shrink-0">{row.kind}</span>
    </button>)}
  </div>;
}
