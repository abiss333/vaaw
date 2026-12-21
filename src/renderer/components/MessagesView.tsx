import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  MailCheck,
  MessageSquare,
  Plus,
  Search,
  Send,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { ScConversation, ScMessage, ScUser } from '../../shared/types';
import { formatHistoryDate, getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { t } from '../../i18n';

interface MessagesViewProps {
  myUserId?: number | null;
  conversations: ScConversation[];
  loadingConversations: boolean;
  selectedOtherUserId: number | null;
  selectedOtherUserHint: ScUser | null;
  messages: ScMessage[];
  loadingMessages: boolean;
  hasMoreMessages: boolean;
  sending: boolean;
  sendError: string | null;
  onSelectConversation: (otherUser: ScUser) => void;
  onLoadMoreMessages: () => void;
  onSendMessage: (otherUserId: number, contents: string) => Promise<void>;
  onMarkRead: (otherUserId: number, read: boolean) => Promise<void>;
  onSearchUsers: (query: string) => Promise<ScUser[]>;
  onOpenUser: (userId: number) => void;
}

function getMessageSenderId(msg: ScMessage): number | null {
  if (msg.sender?.id !== undefined && msg.sender?.id !== null) {
    return Number(msg.sender.id);
  }
  if (msg.sender_urn) {
    const parts = msg.sender_urn.split(':');
    const last = Number(parts[parts.length - 1]);
    if (Number.isFinite(last)) return last;
  }
  return null;
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  myUserId,
  conversations,
  loadingConversations,
  selectedOtherUserId,
  selectedOtherUserHint,
  messages,
  loadingMessages,
  hasMoreMessages,
  sending,
  sendError,
  onSelectConversation,
  onLoadMoreMessages,
  onSendMessage,
  onMarkRead,
  onSearchUsers,
  onOpenUser,
}) => {
  const [filterText, setFilterText] = useState('');
  const [draftText, setDraftText] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<ScUser[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [selectedOtherUserId, messages.length]);

  useEffect(() => {
    if (!composeOpen) return;
    const q = userSearchQuery.trim();
    if (!q) {
      setUserSearchResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearchingUsers(true);
      void onSearchUsers(q)
        .then((users) => {
          setUserSearchResults(users.filter((u) => u.id !== myUserId));
        })
        .catch(() => {
          setUserSearchResults([]);
        })
        .finally(() => {
          setSearchingUsers(false);
        });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [composeOpen, userSearchQuery, myUserId, onSearchUsers]);

  const filteredConversations = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => {
      const name = conv.otherUser?.username?.toLowerCase() || '';
      const last = conv.last_message?.content?.toLowerCase() || '';
      return name.includes(q) || last.includes(q);
    });
  }, [conversations, filterText]);

  const activeConversation = useMemo(
    () =>
      conversations.find((c) => Number(c.otherUser?.id) === Number(selectedOtherUserId)) || null,
    [conversations, selectedOtherUserId]
  );

  const activeOtherUser: ScUser | null = useMemo(() => {
    if (activeConversation?.otherUser) return activeConversation.otherUser;
    if (selectedOtherUserHint && Number(selectedOtherUserHint.id) === Number(selectedOtherUserId)) {
      return selectedOtherUserHint;
    }
    return null;
  }, [activeConversation, selectedOtherUserHint, selectedOtherUserId]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedOtherUserId || !draftText.trim() || sending) return;
    const text = draftText.trim();
    setDraftText('');
    try {
      await onSendMessage(selectedOtherUserId, text);
    } catch {
      setDraftText(text);
    }
  };

  return (
    <div className="messages-surface space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium wc-accent-light mb-1">
            <MessageSquare className="w-3.5 h-3.5" />
            {t('main.messagesTitle')}
          </div>
          <h1 className="text-2xl font-bold text-white">{t('main.messagesHeading')}</h1>
        </div>
      </div>

      <div className="h-[calc(100vh-340px)] min-h-[380px] flex rounded-2xl border border-white/[0.08] bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]/80 overflow-hidden shadow-xl">
        {/* Conversations sidebar */}
        <aside className="w-80 shrink-0 border-r border-white/[0.07] flex flex-col bg-black/20">
          <div className="p-3 border-b border-white/[0.07] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200">
                {t('main.messagesDialogs', { count: conversations.length })}
              </span>
              <button
                type="button"
                onClick={() => {
                  setComposeOpen((v) => !v);
                  setUserSearchQuery('');
                  setUserSearchResults([]);
                }}
                className="h-7 px-2.5 rounded-lg wc-accent-soft-bg border wc-accent-border wc-accent-light hover:brightness-110 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                {composeOpen ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                {composeOpen ? t('main.loginShellCancel') : t('main.messagesNewChat')}
              </button>
            </div>

            {composeOpen ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[color:var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder={t('main.messagesSearchArtists')}
                    autoFocus
                    className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-black/45 border border-white/10 text-xs text-white placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1">
                  {searchingUsers ? (
                    <div className="text-[11px] text-[color:var(--text-muted)] px-2 py-2">{t('main.messagesSearchingUsers')}</div>
                  ) : userSearchResults.length === 0 && userSearchQuery.trim() ? (
                    <div className="text-[11px] text-[color:var(--text-muted)] px-2 py-2">{t('main.messagesNotFound')}</div>
                  ) : (
                    userSearchResults.map((u) => {
                      const av = getHighResArtwork(u.avatar_url, null, 300);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setComposeOpen(false);
                            onSelectConversation(u);
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] text-left cursor-pointer transition"
                        >
                          {av ? (
                            <ArtworkImage src={av} alt="" fallbackText={u?.username || 'SoundCloud'} className="w-8 h-8 rounded-full shrink-0" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center shrink-0">
                              <UserIcon className="w-3.5 h-3.5 text-zinc-400" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-white truncate flex items-center gap-1">
                              <span className="truncate" title={u.username}>{u.username}</span>
                              {(u.verified || u.badges?.verified) && (
                                <CheckCircle2 className="w-3 h-3 text-sky-400 shrink-0" />
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[color:var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder={t('main.messagesSearchPlaceholder')}
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] border border-white/[0.08] text-xs text-white placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none"
                />
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {loadingConversations && conversations.length === 0 ? (
              <div className="py-10 text-center text-xs text-[color:var(--text-muted)]">{t('main.messagesLoadingDialogs')}</div>
            ) : filteredConversations.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-[color:var(--text-muted)]">
                {t('main.messagesNoDialogs')}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const other = conv.otherUser;
                const otherId = Number(other?.id);
                const selected = Number(selectedOtherUserId) === otherId;
                const unread = !conv.read;
                const avatar = getHighResArtwork(other?.avatar_url, null, 300);

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      if (other) onSelectConversation(other);
                    }}
                    className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? 'wc-accent-soft-bg wc-accent-border text-white'
                        : unread
                          ? 'bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] border-white/[0.08] text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)]'
                          : 'bg-transparent border-transparent text-zinc-300 hover:bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)]'
                    }`}
                  >
                    <div className="relative w-10 h-10 rounded-full shrink-0 bg-zinc-800 overflow-hidden border border-white/10">
                      {avatar ? (
                        <ArtworkImage src={avatar} alt="" fallbackText={other?.username || 'SC'} className="w-full h-full" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs font-bold text-zinc-400">
                          {(other?.username || 'SC').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-xs truncate ${
                            unread ? 'font-bold text-white' : 'font-semibold text-zinc-100'
                          }`}
                         title={other?.username || t('main.messagesUserFallback')}>
                          {other?.username || t('main.messagesUserFallback')}
                        </span>
                        {conv.last_message?.sent_at && (
                          <span className="text-[10px] text-[color:var(--text-muted)] shrink-0 tabular-nums">
                            {formatHistoryDate(conv.last_message.sent_at)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span
                          className={`text-[11px] truncate ${
                            unread ? 'text-zinc-200 font-medium' : 'text-zinc-400'
                          }`}
                         title={conv.last_message?.content || t('main.messagesNoMessages')}>
                          {conv.last_message?.content || t('main.messagesNoMessages')}
                        </span>
                        {unread && (
                          <span className="w-2 h-2 rounded-full wc-accent-bg shrink-0" />
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Active conversation thread */}
        <section className="flex-1 min-w-0 flex flex-col bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]/40">
          {!selectedOtherUserId || !activeOtherUser ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] border border-white/[0.08] flex items-center justify-center mb-3">
                <MessageSquare className="w-7 h-7 wc-accent-light" />
              </div>
              <h3 className="text-sm font-semibold text-white">{t('main.messagesChooseDialog')}</h3>
              <p className="text-xs text-[color:var(--text-muted)] mt-1 max-w-sm">
                {t('main.messagesChooseDialogSub')}
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between gap-3 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]/75 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenUser(activeOtherUser.id)}
                  className="flex items-center gap-3 min-w-0 group cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-full overflow-hidden bg-zinc-800 border border-white/10 shrink-0">
                    {activeOtherUser.avatar_url ? (
                      <ArtworkImage
                        src={getHighResArtwork(activeOtherUser.avatar_url, null, 300)}
                        alt=""
                        fallbackText={activeOtherUser.username}
                        className="w-full h-full"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-bold text-zinc-400">
                        {activeOtherUser.username.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 text-left">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-white group-hover:underline truncate" title={activeOtherUser.username}>
                        {activeOtherUser.username}
                      </span>
                      {(activeOtherUser.verified || activeOtherUser.badges?.verified) && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400">{t('main.messagesOpenScProfile')}</div>
                  </div>
                </button>

                {activeConversation && (
                  <button aria-label={
                      activeConversation.read ? t('main.messagesMarkUnread') : t('main.messagesMarkRead')
                    }
                    type="button"
                    onClick={() =>
                      void onMarkRead(activeOtherUser.id, !activeConversation.read)
                    }
                    className="h-8 px-2.5 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] border border-white/[0.08] text-[11px] text-zinc-300 flex items-center gap-1.5 shrink-0 cursor-pointer"
                    title={
                      activeConversation.read ? t('main.messagesMarkUnread') : t('main.messagesMarkRead')
                    }
                  >
                    <MailCheck className="w-3.5 h-3.5 wc-accent-light" />
                    {activeConversation.read ? t('main.messagesUnreadShort') : t('main.messagesReadShort')}
                  </button>
                )}
              </div>

              {/* Message list */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5">
                {hasMoreMessages && (
                  <div className="flex justify-center pb-2">
                    <button
                      type="button"
                      onClick={onLoadMoreMessages}
                      className="h-7 px-3 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] text-[11px] text-zinc-300 cursor-pointer"
                    >
                      {t('main.messagesLoadEarlier')}
                    </button>
                  </div>
                )}

                {loadingMessages && messages.length === 0 ? (
                  <div className="py-14 text-center text-xs text-[color:var(--text-muted)]">
                    {t('main.messagesLoadingThread')}
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-14 text-center text-xs text-[color:var(--text-muted)]">
                    {t('main.messagesEmptyThread')}
                  </div>
                ) : (
                  messages.map((msg) => {
                    const senderId = getMessageSenderId(msg);
                    const isMine = myUserId ? senderId === Number(myUserId) : false;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                            isMine
                              ? 'wc-accent-bg text-[color:var(--wc-on-accent,#ffffff)] rounded-br-md shadow'
                              : 'bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] border border-white/[0.08] text-zinc-100 rounded-bl-md'
                          }`}
                        >
                          {msg.content}
                        </div>
                        <span className="text-[10px] text-[color:var(--text-muted)] mt-1 px-1 tabular-nums">
                          {formatHistoryDate(msg.sent_at)}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {sendError && (
                <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
                  {sendError}
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={handleSend}
                className="p-3 border-t border-white/[0.07] bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]/75 flex items-end gap-2 shrink-0"
              >
                <textarea
                  rows={1}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder={t('main.messagesWriteTo', { username: activeOtherUser.username })}
                  className="flex-1 min-h-[38px] max-h-28 py-2 px-3.5 rounded-xl bg-black/45 border border-white/10 text-xs text-white placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none resize-none"
                />
                <button
                  type="submit"
                  disabled={sending || !draftText.trim()}
                  className="h-[38px] px-4 rounded-xl wc-accent-btn hover:brightness-110 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? t('main.messagesSending') : t('main.messagesSend')}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
