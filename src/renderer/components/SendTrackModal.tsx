import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MessageSquare, Search, Send, X } from 'lucide-react';
import type { ScConversation, ScTrack, ScUser } from '../../shared/types';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

export interface SendTrackModalProps {
  track: ScTrack;
  conversations: ScConversation[];
  myUserId?: number | null;
  sending: boolean;
  error?: string | null;
  onClose: () => void;
  /** Отправляет трек пользователю: caption + permalink трека формирует App. */
  onSend: (otherUserId: number, caption: string) => Promise<void>;
  onSearchUsers: (query: string) => Promise<ScUser[]>;
}

/**
 * «Отправить трек в личные сообщения»: выбор существующего диалога или поиск
 * нового пользователя (тот же сценарий, что в «Новый чат» мессенджера).
 * Оверлей и диалог — слои 200+, фокус уходит на поле ввода, Escape/клик по фону закрывают.
 */
export const SendTrackModal: React.FC<SendTrackModalProps> = ({
  track,
  conversations,
  myUserId,
  sending,
  error,
  onClose,
  onSend,
  onSearchUsers,
}) => {
  const [caption, setCaption] = useState('');
  const [userQuery, setUserQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ScUser[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  // Поиск пользователя для нового диалога (дебаунс как в композере мессенджера)
  useEffect(() => {
    const q = userQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(() => {
      void onSearchUsers(q)
        .then((users) => setSearchResults(users.filter((u) => u.id !== myUserId)))
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [userQuery, myUserId, onSearchUsers]);

  const sortedConversations = useMemo(
    () =>
      [...conversations].sort(
        (a, b) =>
          new Date(b.last_message?.sent_at || 0).getTime() -
          new Date(a.last_message?.sent_at || 0).getTime()
      ),
    [conversations]
  );

  const artwork = getHighResArtwork(track.artwork_url, track.user?.avatar_url ?? null, 300);

  const send = (otherUserId: number) => {
    if (sending) return;
    void onSend(otherUserId, caption.trim());
  };

  return (
    <div
      className="app-backdrop fixed inset-0 z-[210] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('main.messagesSendTrackTitle')}
        className="app-dialog relative w-full max-w-md overflow-hidden rounded-2xl border border-white/[0.1] bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3">
          <MessageSquare className="h-5 w-5 wc-accent-light shrink-0" />
          <h2 className="min-w-0 flex-1 truncate text-sm font-bold text-white">
            {t('main.messagesSendTrackTitle')}
          </h2>
          <Tooltip label={t('common.close')}>
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </Tooltip>
        </header>

        {/* Трек, который отправляем */}
        <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3">
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-zinc-800">
            <ArtworkImage
              src={artwork || null}
              alt=""
              fallbackText={track.title}
              className="h-full w-full"
            />
          </div>
          <div className="min-w-0 flex-1">
            <Tooltip label={track.title} className="w-full min-w-0">
              <p className="truncate text-sm font-semibold text-white">{track.title}</p>
            </Tooltip>
            <p className="truncate text-[11px] text-zinc-400">
              {track.user?.username}
              {track.duration ? ` · ${formatDuration(track.duration)}` : ''}
            </p>
          </div>
        </div>

        <div className="px-4 pt-3">
          <input
            ref={inputRef}
            type="text"
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) event.preventDefault();
            }}
            placeholder={t('main.messagesSendTrackPlaceholder')}
            className="h-9 w-full rounded-xl border border-white/10 bg-black/45 px-3 text-xs text-white placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none"
          />
          <p className="mt-2 text-[11px] text-[color:var(--text-muted)]">{t('main.messagesSendTrackHint')}</p>
        </div>

        <div className="max-h-56 overflow-y-auto px-3 py-2 space-y-1">
          {sortedConversations.length === 0 && !userQuery.trim() && (
            <p className="px-2 py-3 text-center text-[11px] text-[color:var(--text-muted)]">
              {t('main.messagesNoDialogs')}
            </p>
          )}
          {sortedConversations.map((conv) => {
            const other = conv.otherUser;
            if (!other) return null;
            const avatar = getHighResArtwork(other.avatar_url, null, 300);
            return (
              <button
                key={conv.id}
                type="button"
                disabled={sending}
                onClick={() => send(Number(other.id))}
                className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] disabled:opacity-60 cursor-pointer"
              >
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border border-white/10 bg-zinc-800">
                  <ArtworkImage
                    src={avatar || null}
                    alt=""
                    fallbackText={other.username || 'SC'}
                    className="h-full w-full"
                  />
                </div>
                <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-100">
                  {other.username}
                </span>
                <Send className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              </button>
            );
          })}
        </div>

        {/* Новый пользователь */}
        <div className="border-t border-white/[0.08] px-4 py-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[color:var(--text-muted)]" />
            <input
              type="text"
              value={userQuery}
              onChange={(event) => setUserQuery(event.target.value)}
              placeholder={t('main.messagesSearchArtists')}
              className="h-8 w-full rounded-lg border border-white/10 bg-black/45 pl-8 pr-2.5 text-xs text-white placeholder:text-[color:var(--text-muted)] outline-none wc-accent-focus"
            />
          </div>
          <div className="mt-1.5 max-h-36 overflow-y-auto space-y-1">
            {searching ? (
              <p className="px-2 py-2 text-[11px] text-[color:var(--text-muted)]">{t('main.messagesSearchingUsers')}</p>
            ) : userQuery.trim() && searchResults.length === 0 ? (
              <p className="px-2 py-2 text-[11px] text-[color:var(--text-muted)]">{t('main.messagesNotFound')}</p>
            ) : (
              searchResults.map((user) => {
                const avatar = getHighResArtwork(user.avatar_url, null, 300);
                return (
                  <button
                    key={user.id}
                    type="button"
                    disabled={sending}
                    onClick={() => send(Number(user.id))}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] disabled:opacity-60 cursor-pointer"
                  >
                    <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-white/10 bg-zinc-800">
                      <ArtworkImage
                        src={avatar || null}
                        alt=""
                        fallbackText={user.username || 'SC'}
                        className="h-full w-full"
                      />
                    </div>
                    <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-100">
                      {user.username}
                    </span>
                    {(user.verified || user.badges?.verified) && (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    )}
                    <Send className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  </button>
                );
              })
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="border-t border-white/[0.08] px-4 py-2.5 text-[11px] leading-snug text-rose-300">
            {error}
          </p>
        )}
        {sending && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
            <Loader2 className="h-6 w-6 animate-spin text-white/80" />
          </div>
        )}
      </div>
    </div>
  );
};
