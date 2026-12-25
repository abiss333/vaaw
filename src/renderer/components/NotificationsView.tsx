import React from 'react';
import {
  Bell,
  Heart,
  ListMusic,
  MessageCircle,
  Music,
  Play,
  Repeat2,
  UserPlus,
} from 'lucide-react';
import type {
  ScNotificationFilter,
  ScNotificationItem,
  ScTrack,
} from '../../shared/types';
import { formatHistoryDate, getHighResArtwork } from '../utils/format';
import { InfiniteScrollSentinel } from './InfiniteScrollSentinel';
import { ArtworkImage } from './ArtworkImage';
import { useTrackMenu } from './TrackMenuProvider';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';

interface NotificationsViewProps {
  items: ScNotificationItem[];
  activeFilter: ScNotificationFilter;
  seenIds?: Set<string>;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  /** Первичная загрузка упала: пустое состояние показывает ошибку и повтор. */
  loadError?: boolean;
  onRetry?: () => void;
  onChangeFilter: (filter: ScNotificationFilter) => void;
  onLoadMore: () => void;
  onOpenUser: (userId: number) => void;
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onOpenPlaylist: (playlistKey: string | number) => void;
}

const NOTIFICATION_FILTERS: Array<{ id: ScNotificationFilter; labelKey: 'main.notificationsFilterAll' | 'main.notificationsFilterLikes' | 'main.notificationsFilterReposts' | 'main.notificationsFilterFollowers' | 'main.notificationsFilterComments' }> = [
  { id: 'all', labelKey: 'main.notificationsFilterAll' },
  { id: 'likes', labelKey: 'main.notificationsFilterLikes' },
  { id: 'reposts', labelKey: 'main.notificationsFilterReposts' },
  { id: 'follows', labelKey: 'main.notificationsFilterFollowers' },
  { id: 'comments', labelKey: 'main.notificationsFilterComments' },
];

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  items,
  activeFilter,
  seenIds,
  hasMore,
  loading,
  loadingMore,
  loadError = false,
  onRetry,
  onChangeFilter,
  onLoadMore,
  onOpenUser,
  onPlayTrack,
  onOpenPlaylist,
}) => {
  const trackMenu = useTrackMenu();
  const playableTracks = items.map((n) => n.track).filter((t): t is ScTrack => Boolean(t));

  const getBadge = (item: ScNotificationItem) => {
    const notificationType = item.type.toLowerCase();
    if (notificationType.includes('like')) {
      return {
        icon: Heart,
        isAccent: true,
        color: 'wc-accent-pill',
        label: item.text || (notificationType.includes('playlist') ? t('main.notificationsLikedPlaylist') : t('main.notificationsLikedTrack')),
      };
    }
    if (notificationType.includes('repost')) {
      return {
        icon: Repeat2,
        isAccent: false,
        color: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30',
        label: item.text || (notificationType.includes('playlist') ? t('main.notificationsRepostedPlaylist') : t('main.notificationsRepostedTrack')),
      };
    }
    if (notificationType.includes('comment') || notificationType.includes('mention')) {
      return {
        icon: MessageCircle,
        isAccent: false,
        color: 'text-sky-400 bg-sky-500/15 border-sky-500/30',
        label: notificationType.includes('mention') ? t('main.notificationsMentioned') : t('main.notificationsCommented'),
      };
    }
    if (notificationType.includes('follow') || notificationType.includes('affiliation')) {
      return {
        icon: UserPlus,
        isAccent: false,
        color: 'text-violet-400 bg-violet-500/15 border-violet-500/30',
        label: item.text || t('main.notificationsFollowed'),
      };
    }
    return {
      icon: Music,
      isAccent: false,
      color: 'text-amber-400 bg-amber-500/15 border-amber-500/30',
      label: item.text || t('main.notificationsReleased'),
    };
  };

  return (
    <div className="notifications-surface space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium wc-accent-light mb-1">
            <Bell className="w-3.5 h-3.5" />
            {t('main.notificationsKicker')}
          </div>
          <h1 className="text-2xl font-bold text-white">{t('main.notificationsTitle')}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {NOTIFICATION_FILTERS.map((f) => {
            const selected = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onChangeFilter(f.id)}
                className={`h-8 px-3 rounded-xl text-xs font-medium transition cursor-pointer ${
                  selected
                    ? 'wc-accent-btn text-white'
                    : 'bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] text-zinc-400 hover:text-white border border-white/[0.06]'
                }`}
              >
                {t(f.labelKey)}
              </button>
            );
          })}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 px-4 text-center rounded-2xl border border-white/[0.05] bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)]">
          <div className="w-12 h-12 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] flex items-center justify-center mb-3">
            <Bell className="w-6 h-6 text-[color:var(--text-muted)]" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-200">
            {loadError && !loading ? t('common.toastLoadSoundCloudFailed') : loading ? t('main.notificationsLoading') : t('main.notificationsEmptyTitle')}
          </h3>
          <p className="text-xs text-[color:var(--text-muted)] mt-1 max-w-sm">
            {loadError && !loading ? t('main.loadErrorSubtitle') : t('main.notificationsEmptyHint')}
          </p>
          {loadError && !loading && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 h-9 px-5 rounded-xl text-xs font-semibold text-amber-100 hover:text-white bg-amber-500/15 hover:bg-amber-500/25 transition cursor-pointer"
            >
              {t('common.retry')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const badge = getBadge(item);
            const Icon = badge.icon;
            const userAvatar = getHighResArtwork(item.user?.avatar_url, null, 300);
            const trackArt = item.track
              ? getHighResArtwork(item.track.artwork_url, item.track.user?.avatar_url, 300)
              : item.playlist
                ? getHighResArtwork(item.playlist.artwork_url, item.playlist.user?.avatar_url, 300)
                : '';
            const isComment =
              item.type.toLowerCase().includes('comment') ||
              item.type.toLowerCase().includes('mention');
            const isUnseen = seenIds ? !seenIds.has(item.id) : false;

            return (
              <div
                key={item.id}
                onContextMenu={item.track && trackMenu ? (event) => trackMenu.openTrackMenu(event, item.track!, playableTracks) : undefined}
                onClick={() => {
                  if (item.track) onPlayTrack(item.track, playableTracks);
                  else if (item.playlist) onOpenPlaylist(item.playlist.id);
                  else if (item.user?.id) onOpenUser(item.user.id);
                }}
                className={`group flex items-center gap-3.5 p-3 rounded-2xl border transition cursor-pointer ${
                  isUnseen
                    ? 'wc-accent-soft-bg wc-accent-border'
                    : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] border-white/[0.06]'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (item.user?.id) onOpenUser(item.user.id);
                  }}
                  className="relative w-11 h-11 rounded-full shrink-0 bg-zinc-800 overflow-hidden border border-white/10 cursor-pointer"
                >
                  {userAvatar ? (
                    <ArtworkImage src={userAvatar} alt="" fallbackText={item.user?.username || 'SC'} className="w-full h-full" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs font-bold text-zinc-400">
                      SC
                    </div>
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {isUnseen && (
                      <Tooltip label={t('main.notificationsNewBadgeTitle')}><span
                        className="w-1.5 h-1.5 rounded-full wc-accent-bg shrink-0"
                       
                      /></Tooltip>
                    )}
                    {item.user ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (item.user?.id) onOpenUser(item.user.id);
                        }}
                        className="font-semibold text-white hover:underline cursor-pointer"
                      >
                        {item.user.username}
                      </button>
                    ) : (
                      <span className="font-semibold text-white">SoundCloud</span>
                    )}
                    <span className="text-zinc-400">{badge.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] ${badge.color}`}
                    >
                      <Icon className="w-2.5 h-2.5" />
                    </span>
                  </div>

                  {isComment && item.text && (
                    <div className="text-xs text-zinc-200 bg-black/25 border border-white/[0.06] rounded-lg px-2.5 py-1.5 mt-1.5 line-clamp-2">
                      «{item.text}»
                    </div>
                  )}

                  {item.track && (
                    <Tooltip label={t('main.notificationsOpenTrackAria')} className="w-full min-w-0"><button aria-label={t('main.notificationsOpenTrackAria')}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const url = item.track?.permalink_url;
                        if (url) window.open(url, '_blank');
                        else if (item.track) onPlayTrack(item.track, playableTracks);
                      }}
                     
                      className="notif-track-link text-xs font-medium truncate mt-0.5 block max-w-full text-left cursor-pointer"
                    >
                      {item.track.title}
                    </button></Tooltip>
                  )}
                  {!item.track && item.playlist && (
                    <Tooltip label={item.playlist.title} className="w-full min-w-0"><div className="text-xs font-medium text-sky-300 truncate mt-0.5">
                      {item.playlist.title}
                    </div></Tooltip>
                  )}
                  <div className="text-[11px] text-[color:var(--text-muted)] mt-0.5">
                    {formatHistoryDate(item.created_at)}
                  </div>
                </div>

                {trackArt && (
                  <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-800 border border-white/10">
                    <ArtworkImage src={trackArt} alt="" fallbackText={item.track?.title || t('player.trackFallback')} className="w-full h-full" />
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                      {item.track ? (
                        <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                      ) : (
                        <ListMusic className="w-4 h-4 text-white" />
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <InfiniteScrollSentinel hasMore={hasMore} loading={loadingMore} onLoadMore={onLoadMore} />
    </div>
  );
};
