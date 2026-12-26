import { useEffect, useRef, useState } from 'react';
import { formatDate } from '../../i18n/intl';
import { MessageSquare, RefreshCw, Send, X } from 'lucide-react';
import type { ScComment, ScTrack, DriftuneBridge } from '../../shared/types';
import { useTrackMenu } from './TrackMenuProvider';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';
import { TrackLink, UserLink } from './EntityLink';

export function openTrackComments(tracks: ScTrack[], title?: string) {
  window.dispatchEvent(new CustomEvent('driftune:comments', { detail: { tracks, title } }));
}
export function CommentsModal({ bridge, onOpenUser, onOpenTrack }: { bridge: DriftuneBridge; onOpenUser?: (userId: number) => void; onOpenTrack?: (track: ScTrack) => void }) {
  const trackMenu = useTrackMenu();
  const [target, setTarget] = useState<{ tracks: ScTrack[]; title?: string } | null>(null);
  const [trackId, setTrackId] = useState(0);
  const [items, setItems] = useState<ScComment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const generation = useRef(0);
  const trackRef = useRef(trackId); trackRef.current = trackId;
  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent<{ tracks: ScTrack[]; title?: string }>).detail;
      if (!detail?.tracks?.length) return;
      generation.current++; setTarget(detail); setTrackId(detail.tracks[0].id); setBody('');
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { generation.current++; setTarget(null); } };
    window.addEventListener('driftune:comments', open); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('driftune:comments', open); window.removeEventListener('keydown', key); };
  }, []);
  async function load(append = false) {
    const seq = ++generation.current;
    setLoading(true); setError('');
    try {
      const result = await bridge.getTrackComments(trackId, append ? cursor : null);
      if (seq !== generation.current) return;
      setItems((prev) => append ? [...new Map([...prev, ...result.items].map((c) => [c.id, c])).values()] : result.items);
      setCursor(result.nextHref);
    } catch (err) { if (seq === generation.current) setError(err instanceof Error ? err.message : t('main.commentsLoadFailed')); }
    finally { if (seq === generation.current) setLoading(false); }
  }
  useEffect(() => {
    setItems([]); setCursor(null); setBody('');
    if (target && trackId) void load();
    return () => { generation.current++; };
  }, [trackId, target, bridge]);
  if (!target) return null;
  const track = target.tracks.find((t) => t.id === trackId);
  // Переходы по именам (этап 6): модалка закрывается перед навигацией.
  const openUser = onOpenUser ? (id: number) => { setTarget(null); onOpenUser(id); } : undefined;
  const openTrackPage = onOpenTrack ? (t: ScTrack) => { setTarget(null); onOpenTrack(t); } : undefined;
  return <div className="app-backdrop fixed inset-0 z-[220] bg-black/75 flex items-center justify-center p-5" onClick={() => setTarget(null)}>
    <section role="dialog" aria-modal="true" aria-label={t('main.commentsTitle')} onClick={(e) => e.stopPropagation()} className="app-dialog w-full max-w-lg max-h-[80vh] flex flex-col rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] shadow-2xl overflow-hidden">
      <header className="p-4 flex items-center gap-3 border-b border-white/10" onContextMenu={track && trackMenu ? (event) => trackMenu.openTrackMenu(event, track, target.tracks) : undefined}><MessageSquare className="w-5 h-5" /><div className="flex-1 min-w-0"><h2 className="font-semibold">{t('main.commentsTitle')}</h2><Tooltip label={target.title || track?.title || ''} className="w-full min-w-0 flex">{track && !target.title ? (
  <TrackLink track={track} onOpenTrack={openTrackPage} className="text-xs text-zinc-400 truncate hover:text-white">{track.title}</TrackLink>
) : (
  <p className="text-xs text-zinc-400 truncate">{target.title || track?.title}</p>
)}</Tooltip></div><Tooltip label={t('main.commentsRefresh')}><button aria-label={t('main.commentsRefresh')} onClick={() => void load()} disabled={loading}><RefreshCw className="w-4 h-4" /></button></Tooltip><Tooltip label={t('common.close')}><button aria-label={t('common.close')} onClick={() => setTarget(null)}><X className="w-5 h-5" /></button></Tooltip></header>
      {target.tracks.length > 1 && <div className="p-3 border-b border-white/10"><p className="text-xs text-zinc-400 mb-2">{t('main.commentsThreadHint')}</p><select value={trackId} onChange={(e) => setTrackId(Number(e.target.value))} className="w-full rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] p-2 text-sm">{target.tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>}
      <div className="overflow-y-auto flex-1 min-h-32 p-4 space-y-4">{loading && !items.length && <p className="text-sm text-zinc-400">{t('player.loadingShort')}</p>}{!loading && !items.length && !error && <p className="text-sm text-[color:var(--text-muted)]">{t('main.commentsEmpty')}</p>}{items.map((c) => <article key={c.id}><div className="flex gap-2 text-xs text-zinc-400"><UserLink userId={c.user?.id} onOpen={openUser} className="font-bold text-zinc-200 hover:text-white">{c.user?.username || 'SoundCloud'}</UserLink><time>{formatDate(new Date(c.created_at))}</time></div><p className="text-sm whitespace-pre-wrap break-words mt-1">{c.body}</p></article>)}{cursor && <button disabled={loading} className="text-xs text-zinc-300" onClick={() => void load(true)}>{t('profile.loadMore')}</button>}</div>
      {error && <p role="alert" className="px-4 py-2 text-xs text-rose-300 break-words">{error}</p>}
      <form className="p-3 flex gap-2 border-t border-white/10" onSubmit={async (event) => {
        event.preventDefault(); if (!body.trim() || sending) return;
        const id = trackId; setSending(true); setError('');
        try { const comment = await bridge.postTrackComment(id, body.trim()); if (trackRef.current === id) { setItems((prev) => [comment, ...prev.filter((c) => c.id !== comment.id)]); setBody(''); } }
        catch (err) { if (trackRef.current === id) setError(err instanceof Error ? err.message : t('main.commentsSendFailed')); }
        finally { setSending(false); }
      }}><input aria-label={t('main.commentsInputAria')} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('main.commentsPlaceholder')} className="flex-1 min-w-0 bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] border border-white/10 rounded-xl p-2 text-sm" /><Tooltip label={t('main.commentsPublishAria')}><button aria-label={t('main.commentsPublishAria')} disabled={sending || !body.trim()} className="p-2 rounded-xl wc-accent-btn disabled:opacity-40"><Send className="w-4 h-4" /></button></Tooltip></form>
    </section>
  </div>;
}
