import React, { useEffect, useRef, useState } from 'react';
import { Loader2, MessageSquare, Send } from 'lucide-react';
import type { DriftuneBridge, ScComment } from '../../shared/types';
import { formatDate } from '../../i18n/intl';
import { getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { Tooltip } from './Tooltip';
import { UserLink } from './EntityLink';
import { t } from '../../i18n';

export interface TrackCommentsProps {
  bridge: DriftuneBridge;
  trackId: number;
  /** Открыть профиль автора комментария по клику на имя (этап 6). */
  onOpenUser?: (userId: number) => void;
}

/**
 * Встроенные комментарии страницы трека: список (аватар/имя/время/текст),
 * подгрузка следующей страницы по кнопке, отправка по Enter и кнопкой,
 * лимит 1000 символов. Генерация (generation-guard) отсекает ответы ушедшего трека.
 */
export const TrackComments: React.FC<TrackCommentsProps> = ({ bridge, trackId, onOpenUser }) => {
  const [items, setItems] = useState<ScComment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const trackIdRef = useRef(trackId);
  trackIdRef.current = trackId;

  const load = async (append = false) => {
    const seq = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const result = await bridge.getTrackComments(trackIdRef.current, append ? cursor : null);
      if (seq !== generation.current) return;
      setItems((prev) =>
        append
          ? [...new Map([...prev, ...result.items].map((c) => [c.id, c])).values()]
          : result.items
      );
      setCursor(result.nextHref);
    } catch (err) {
      if (seq === generation.current) {
        setError(err instanceof Error ? err.message : t('main.commentsLoadFailed'));
      }
    } finally {
      if (seq === generation.current) setLoading(false);
    }
  };

  // Смена трека — полный сброс состояния; уход со страницы инвалидирует ответ в полёте.
  useEffect(() => {
    setItems([]);
    setCursor(null);
    setBody('');
    setError('');
    if (Number.isSafeInteger(trackId) && trackId > 0) {
      void load();
    }
    return () => {
      generation.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, bridge]);

  const submit = async () => {
    const text = body.trim();
    if (!text || sending || text.length > 1000) return;
    const id = trackIdRef.current;
    setSending(true);
    setError('');
    try {
      const comment = await bridge.postTrackComment(id, text);
      if (trackIdRef.current === id) {
        setItems((prev) => [comment, ...prev.filter((c) => c.id !== comment.id)]);
        setBody('');
      }
    } catch (err) {
      if (trackIdRef.current === id) {
        setError(err instanceof Error ? err.message : t('main.commentsSendFailed'));
      }
    } finally {
      setSending(false);
    }
  };

  const remaining = 1000 - body.length;

  return (
    <section
      aria-label={t('main.commentsTitle')}
      className="glass rounded-[var(--radius-panel)] p-4 sm:p-5"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
        <MessageSquare className="w-4 h-4 wc-accent-light" />
        {t('main.commentsTitle')}
      </h2>

      <form
        className="mt-3 flex items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex-1 min-w-0">
          <input
            aria-label={t('main.commentsInputAria')}
            maxLength={1000}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder={t('main.commentsPlaceholder')}
            className="w-full bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] border border-white/10 rounded-xl px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[color-mix(in_srgb,var(--wc-accent)_55%,transparent)]"
          />
          {body.length > 0 && (
            <div
              aria-hidden="true"
              className={`mt-1 text-right text-[10px] tabular-nums ${remaining < 100 ? 'text-amber-300' : 'text-[color:var(--text-muted)]'}`}
            >
              {body.length}/1000
            </div>
          )}
        </div>
        <Tooltip label={t('main.commentsPublishAria')}>
          <button
            type="submit"
            aria-label={t('main.commentsPublishAria')}
            disabled={sending || !body.trim()}
            className="p-2.5 rounded-xl wc-accent-btn disabled:opacity-40 cursor-pointer"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </Tooltip>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-xs text-rose-300 break-words">
          {error}
        </p>
      )}

      <div className="mt-4 space-y-4">
        {loading && items.length === 0 && (
          <p className="text-xs text-zinc-400">{t('player.loadingShort')}</p>
        )}
        {!loading && items.length === 0 && !error && (
          <p className="text-xs text-[color:var(--text-muted)]">{t('main.commentsEmpty')}</p>
        )}
        {items.map((comment) => {
          const avatar = getHighResArtwork(comment.user?.avatar_url, 300);
          const stamp = Number.isNaN(Date.parse(comment.created_at))
            ? ''
            : formatDate(comment.created_at, { dateStyle: 'medium', timeStyle: 'short' });
          return (
            <article key={comment.id} className="flex items-start gap-3">
              {avatar ? (
                <ArtworkImage
                  src={avatar}
                  alt=""
                  fallbackText={comment.user?.username || 'SC'}
                  className="w-8 h-8 rounded-full shrink-0 bg-zinc-800 object-cover"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center shrink-0 text-[10px] font-bold text-zinc-400">
                  {(comment.user?.username || 'SC').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <UserLink
                    userId={comment.user?.id}
                    onOpen={onOpenUser}
                    className="text-xs font-semibold text-zinc-200 hover:text-white"
                  >
                    {comment.user?.username || 'SoundCloud'}
                  </UserLink>
                  {stamp && (
                    <time className="text-[10px] tabular-nums text-[color:var(--text-muted)]">
                      {stamp}
                    </time>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-zinc-100 whitespace-pre-wrap break-words">
                  {comment.body}
                </p>
              </div>
            </article>
          );
        })}
      </div>

      {cursor && (
        <div className="mt-3 text-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => void load(true)}
            className="h-8 px-4 rounded-lg text-xs font-medium text-zinc-300 border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] hover:text-white transition cursor-pointer disabled:opacity-50"
          >
            {t('profile.loadMore')}
          </button>
        </div>
      )}
    </section>
  );
};
