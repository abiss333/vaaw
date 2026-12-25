import React, { memo, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  ListMusic,
  MapPin,
  MessageSquare,
  Pause,
  Play,
  Pencil,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type { PaginatedResult, ScPlaylist, ScTrack, ScUser, ScUserProfileData } from '../../shared/types';
import { formatCompactNumber, formatStatCount, formatStatParts, getHighResArtwork } from '../utils/format';
import { InfiniteScrollSentinel } from './InfiniteScrollSentinel';
import { TrackList } from './TrackList';
import { ArtworkImage } from './ArtworkImage';
import { t } from '../../i18n';
import { formatDate } from '../../i18n/intl';
import { pickTrackDate, sortByTrackDateDesc } from '../../shared/track';
import { Tooltip } from './Tooltip';

type ProfileTab = 'tracks' | 'playlists' | 'likes' | 'reposts' | 'followers' | 'followings';

interface ProfileViewProps {
  profile: ScUserProfileData | null;
  loading: boolean;
  loadingMore: boolean;
  followers: PaginatedResult<ScUser>;
  followersLoaded: boolean;
  loadingFollowers: boolean;
  loadingMoreFollowers: boolean;
  followings: PaginatedResult<ScUser>;
  followingsLoaded: boolean;
  loadingFollowings: boolean;
  loadingMoreFollowings: boolean;
  followingSet: Set<number>;
  myUserId?: number | null;
  isOwnProfile: boolean;
  isFollowing: boolean;
  followBusy?: boolean;
  currentTrackId?: number;
  isPlaying: boolean;
  likedSet: Set<number>;
  repostedSet: Set<number>;
  density?: 'comfortable' | 'compact';
  accentColor?: string;
  onToggleFollow: (userId: number, follow: boolean) => void;
  onDislike: (track: ScTrack) => void;
  onOpenAuthModal: () => void;
  onEditProfile: () => void;
  onCreatePlaylist: () => void;
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike: (track: ScTrack) => void;
  onToggleRepost: (track: ScTrack) => void;
  onAddToPlaylist: (track: ScTrack) => void;
  onAddToQueue: (track: ScTrack) => void;
  onOpenArtist: (userId: number) => void;
  /** Открыть внутриприложенную страницу трека (по клику на название в списках вкладок). */
  onOpenTrack?: (track: ScTrack) => void;
  onOpenLyrics?: (track: ScTrack) => void;
  onMessageUser?: (user: ScUser) => void;
  onOpenPlaylist: (playlist: ScPlaylist) => void;
  onLoadMoreTracks: () => void;
  onLoadMoreLikes: () => void;
  onLoadMoreReposts: () => void;
  onEnsureFollowers: () => void;
  onLoadMoreFollowers: () => void;
  onEnsureFollowings: () => void;
  onLoadMoreFollowings: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = memo(
  ({
    profile,
    loading,
    loadingMore,
    followers,
    followersLoaded,
    loadingFollowers,
    loadingMoreFollowers,
    followings,
    followingsLoaded,
    loadingFollowings,
    loadingMoreFollowings,
    followingSet,
    myUserId,
    isOwnProfile,
    isFollowing,
    followBusy = false,
    currentTrackId,
    isPlaying,
    likedSet,
    repostedSet,
    density = 'comfortable',
    accentColor = '#ff5500',
    onToggleFollow,
    onDislike,
    onOpenAuthModal,
    onEditProfile,
    onPlayTrack,
    onTogglePlayPause,
    onToggleLike,
    onToggleRepost,
    onAddToPlaylist,
    onAddToQueue,
    onOpenArtist,
    onOpenTrack,
    onOpenLyrics,
    onMessageUser,
    onOpenPlaylist,
    onLoadMoreTracks,
    onLoadMoreLikes,
    onLoadMoreReposts,
    onEnsureFollowers,
    onLoadMoreFollowers,
    onEnsureFollowings,
    onLoadMoreFollowings,
  }) => {
    const [tab, setTab] = useState<ProfileTab>('tracks');

    // Reset tab back to 'tracks' when navigating to a different profile
    useEffect(() => {
      setTab('tracks');
    }, [profile?.user.id]);

    // Lazy-load first 80 followers only when user opens the Подписчики tab
    useEffect(() => {
      if (tab === 'followers' && profile?.user.id && !followersLoaded && !loadingFollowers) {
        onEnsureFollowers();
      }
    }, [tab, profile?.user.id, followersLoaded, loadingFollowers, onEnsureFollowers]);

    // Lazy-load first 80 followings only when user opens the Подписки tab
    useEffect(() => {
      if (tab === 'followings' && profile?.user.id && !followingsLoaded && !loadingFollowings) {
        onEnsureFollowings();
      }
    }, [tab, profile?.user.id, followingsLoaded, loadingFollowings, onEnsureFollowings]);

    // IMPORTANT: Keep all hooks unconditional above early returns (prevents React Hook #310 crashes)
    const rawTracks = profile?.tracks.items;
    const rawLikes = profile?.likes.items;
    const rawReposts = profile?.reposts.items;

    const trackRows = useMemo(
      () => (rawTracks || []).map((t) => ({ track: t })),
      [rawTracks]
    );
    const likeRows = useMemo(
      () => (rawLikes || []).filter((l) => Boolean(l?.track?.id)).map((l) => ({ track: l.track })),
      [rawLikes]
    );
    const repostRows = useMemo(
      () =>
        (rawReposts || [])
          .map((item) => item?.track)
          .filter((t): t is ScTrack => Boolean(t?.id))
          .map((track) => ({ track, badgeText: t('profile.badgeRepost') })),
      [rawReposts]
    );

    if (!profile && loading) {
      return (
        <div className="py-24 text-center text-xs text-zinc-400">
          {t('profile.loadingProfile')}
        </div>
      );
    }

    if (!profile) {
      return (
        <div className="py-24 text-center text-xs text-zinc-400">
          {t('profile.profileUnavailable')}
        </div>
      );
    }

    const renderPersonList = (kind: 'followers' | 'followings') => {
      const isFollowers = kind === 'followers';
      const list = isFollowers ? followers : followings;
      const isLoading = isFollowers ? loadingFollowers : loadingFollowings;
      const isLoadingMore = isFollowers ? loadingMoreFollowers : loadingMoreFollowings;
      const onLoadMore = isFollowers ? onLoadMoreFollowers : onLoadMoreFollowings;
      const items = list.items;
      const keys = isFollowers
        ? {
            loadingNote: t('profile.loadingFollowersNote'),
            emptyTitle: t('profile.noFollowersTitle'),
            emptySubtitle: t('profile.noFollowersSubtitle'),
            shown: t('profile.shownFollowers', { count: items.length }),
          }
        : {
            loadingNote: t('profile.loadingFollowingsNote'),
            emptyTitle: t('profile.noFollowingsTitle'),
            emptySubtitle: t('profile.noFollowingsSubtitle'),
            shown: t('profile.shownFollowings', { count: items.length }),
          };

      if (isLoading && items.length === 0) {
        return (
          <div className="py-12 text-center text-xs text-zinc-400">{keys.loadingNote}</div>
        );
      }
      if (items.length === 0) {
        return (
          <div className="flex flex-col items-center justify-center py-14 px-4 text-center rounded-2xl border border-white/[0.05] bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)]">
            <div className="w-12 h-12 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_10%,transparent)] flex items-center justify-center mb-3">
              <Users className="w-6 h-6 text-[color:var(--text-muted)]" />
            </div>
            <h3 className="text-sm font-semibold text-zinc-200">{keys.emptyTitle}</h3>
            <p className="text-xs text-[color:var(--text-muted)] mt-1 max-w-sm">
              {keys.emptySubtitle}
            </p>
          </div>
        );
      }
      return (
        <>
          <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
            <span>{keys.shown}</span>
            {list.nextHref && <span>{t('profile.loadMoreNote')}</span>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {items.map((person) => {
              const pAvatar = getHighResArtwork(person.avatar_url, null, 300);
              const pLocation = [person.city, person.country_code].filter(Boolean).join(', ');
              const isPersonFollowed = followingSet.has(person.id);
              const isSelf = myUserId === person.id;

              return (
                <div
                  key={person.id}
                  onClick={() => onOpenArtist(person.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenArtist(person.id);
                    }
                  }}
                  className="track-row-opt p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] border border-white/[0.07] flex items-center justify-between gap-3 transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {pAvatar ? (
                      <ArtworkImage
                        src={pAvatar}
                        alt=""
                        fallbackText={person.username}
                        className="w-11 h-11 rounded-full shrink-0 bg-zinc-800"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-zinc-800 flex items-center justify-center shrink-0 text-xs font-bold text-zinc-400">
                        {person.username.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <Tooltip label={person.username} className="w-full min-w-0"><span className="text-xs font-semibold text-white truncate">
                          {person.username}
                        </span></Tooltip>
                        {(person.verified || person.badges?.verified) && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate mt-0.5 tabular-nums">
                        {formatCompactNumber(person.followers_count)} {t('profile.followersShort')}
                        {pLocation ? ` · ${pLocation}` : ''}
                      </div>
                    </div>
                  </div>

                  {!isSelf && (
                    <Tooltip label={isPersonFollowed ? t('profile.unsubscribe') : t('profile.subscribe')}><button aria-label={isPersonFollowed ? t('profile.unsubscribe') : t('profile.subscribe')}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFollow(person.id, !isPersonFollowed);
                      }}

                      className={`h-7 px-2.5 rounded-lg text-[11px] font-medium shrink-0 flex items-center gap-1 transition cursor-pointer ${
                        isPersonFollowed
                          ? 'bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] text-emerald-300 hover:bg-rose-500/20 hover:text-rose-200'
                          : 'wc-accent-soft-bg wc-accent-light hover:bg-[var(--wc-accent)] hover:text-white'
                      }`}
                    >
                      {isPersonFollowed ? (
                        <UserCheck className="w-3.5 h-3.5" />
                      ) : (
                        <UserPlus className="w-3.5 h-3.5" />
                      )}
                    </button></Tooltip>
                  )}
                </div>
              );
            })}
          </div>

          {/* Manual-only pagination button (never auto-loads on scroll) */}
          {list.nextHref && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={onLoadMore}
                className="h-9 px-6 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_26%,transparent)] border border-white/10 text-xs font-semibold text-white flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
              >
                {isLoadingMore ? (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    {t('profile.loadingShort')}
                  </>
                ) : (
                  t('profile.loadMore')
                )}
              </button>
            </div>
          )}
        </>
      );
    };

    const { user, tracks, playlists, likes, reposts } = profile;
    const avatar = getHighResArtwork(user.avatar_url, null, 300);
    const banner = (Array.isArray(user.visuals) ? user.visuals : user.visuals?.visuals)?.[0]?.visual_url;
    const location = [user.city, user.country_code].filter(Boolean).join(', ');
    const isVerified = Boolean(user.verified || user.badges?.verified);

    const tabs: Array<{ id: ProfileTab; label: string; count?: number }> = [
      { id: 'tracks', label: t('library.tracksSection'), count: user.track_count ?? tracks.items.length },
      { id: 'playlists', label: t('library.playlistsSection'), count: playlists.length },
      { id: 'likes', label: t('profile.tabLikes'), count: user.likes_count ?? likes.items.length },
      { id: 'reposts', label: t('profile.tabReposts'), count: user.reposts_count ?? reposts.items.length },
      { id: 'followers', label: t('profile.tabFollowers'), count: user.followers_count ?? followers.items.length },
      { id: 'followings', label: t('profile.tabFollowings'), count: user.followings_count ?? followings.items.length },
    ];

    // «Топ треки»: по прослушиваниям (фолбэк — лайки, затем порядок API).
    const allTopTracks = [...(tracks.items || [])]
      .filter((track) => Boolean(track?.id))
      .sort((a, b) => (b.playback_count ?? b.likes_count ?? 0) - (a.playback_count ?? a.likes_count ?? 0));
    const topTracks = allTopTracks.slice(0, 5);
    // «Последние»: единый критерий сортировки = дата (display_date ?? created_at), свежие первыми.
    const allRecentTracks = sortByTrackDateDesc([...(tracks.items || [])].filter((track) => Boolean(track?.id)));
    const recentTracks = allRecentTracks.slice(0, 5);
    const memberSince = user.created_at && !Number.isNaN(Date.parse(String(user.created_at)))
      ? formatDate(String(user.created_at), { dateStyle: 'long' })
      : null;

    const renderMiniTrackRow = (track: ScTrack, kind: 'top' | 'recent', list: ScTrack[]) => {
      const art = getHighResArtwork(track.artwork_url, track.user?.avatar_url, 300);
      const isCurrent = currentTrackId === track.id;
      const isCurrentPlaying = isCurrent && isPlaying;
      const dateParts = pickTrackDate(track);
      const plays = track.playback_count;
      return (
        <li key={track.id}>
          <div className="group flex items-center gap-3 py-2 px-1 rounded-2xl border border-transparent hover:border-white/[0.06] hover:bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] transition">
            <div className="relative w-11 h-11 shrink-0">
              <div className="absolute inset-0 rounded-xl overflow-hidden bg-zinc-800 border border-white/10">
                <ArtworkImage src={art ?? undefined} alt="" fallbackText={track.title} className="w-full h-full object-cover" />
              </div>
              <button
                type="button"
                aria-label={isCurrentPlaying ? t('library.trackPauseAria', { title: track.title }) : t('library.trackListenAria', { title: track.title })}
                onClick={() => (isCurrent ? onTogglePlayPause() : onPlayTrack(track, list))}
                className="absolute inset-0 rounded-xl flex items-center justify-center bg-black/55 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition cursor-pointer"
              >
                {isCurrentPlaying ? (
                  <Pause className="w-4 h-4 text-white fill-white" />
                ) : (
                  <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                )}
              </button>
            </div>
            <div className="min-w-0 flex-1">
              {onOpenTrack ? (
                <button
                  type="button"
                  onClick={() => onOpenTrack(track)}
                  className="block max-w-full truncate text-left text-[13px] font-medium text-zinc-100 hover:underline hover:text-white cursor-pointer"
                >
                  {track.title}
                </button>
              ) : (
                <span className="block max-w-full truncate text-[13px] font-medium text-zinc-100">
                  {track.title}
                </span>
              )}
              <div className="mt-0.5 text-[11px] text-[color:var(--text-muted)] tabular-nums truncate min-h-[1rem]">
                {kind === 'top'
                  ? plays !== undefined
                    ? formatStatCount(plays, 'common.wordsListens')
                    : track.likes_count
                      ? formatStatCount(track.likes_count, 'common.wordsLikes')
                      : null
                  : dateParts
                    ? `${dateParts.kind === 'release' ? t('profile.releaseDateCaption') : t('profile.uploadDateCaption')}: ${formatDate(dateParts.date, { dateStyle: 'medium' })}`
                    : null}
              </div>
            </div>
          </div>
        </li>
      );
    };

    return (
      <div className="profile-surface @container space-y-5">
        {/* 1. Шапка профиля: баннер + аватар + действия */}
        <header className="relative overflow-hidden rounded-3xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]">
          <div className="relative h-28 @[560px]:h-36 @[1100px]:h-44">
            {banner ? (
              <ArtworkImage
                src={banner}
                alt=""
                fallbackText={user.username}
                loading="eager"
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(120%_140%_at_20%_0%,color-mix(in_srgb,var(--wc-accent)_45%,transparent),transparent_60%),radial-gradient(120%_140%_at_85%_10%,color-mix(in_srgb,var(--wc-accent)_25%,transparent),transparent_55%)]"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent"
            />
          </div>

          <div className="relative px-5 @[560px]:px-6 pb-5">
            <div className="flex flex-col @[640px]:flex-row @[640px]:items-end gap-4 -mt-10 @[560px]:-mt-12">
              <div className="w-24 h-24 @[560px]:w-28 @[560px]:h-28 rounded-full overflow-hidden bg-zinc-800 ring-4 ring-[var(--bg-elevated)] shrink-0">
                {avatar ? (
                  <ArtworkImage src={avatar} alt={user.username} fallbackText={user.username} className="w-full h-full" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xl font-bold text-zinc-400">
                    {user.username.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 @[640px]:pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Tooltip label={user.username} className="w-full min-w-0"><h1 className="text-xl @[560px]:text-2xl font-bold text-white truncate">{user.username}</h1></Tooltip>
                  {isVerified && <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />}
                  {isOwnProfile && (
                    <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full wc-accent-pill border font-semibold">
                      {t('profile.yourProfile')}
                    </span>
                  )}
                </div>

                {user.full_name && user.full_name !== user.username && (
                  <div className="mt-0.5 text-xs text-zinc-300 truncate">{user.full_name}</div>
                )}

                {(location || memberSince) && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                    {location && (
                      <span className="flex min-w-0 items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{location}</span>
                      </span>
                    )}
                    {memberSince && (
                      <span className="flex items-center gap-1">
                        <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                        {t('profile.memberSince', { date: memberSince })}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Действия в шапке — каждая кнопка рабочая */}
              <div className="flex flex-wrap items-center gap-2 shrink-0 @[640px]:pb-1">
                {!isOwnProfile ? (
                  <>
                    {onMessageUser && (
                      <button
                        type="button"
                        onClick={() => onMessageUser(user)}
                        className="h-9 px-3.5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5 wc-accent-light" />
                        {t('profile.writeMessage')}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={followBusy}
                      onClick={() => onToggleFollow(user.id, !isFollowing)}
                      className={`h-9 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                        isFollowing
                          ? 'bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] hover:bg-rose-500/20 border border-white/15 hover:border-rose-500/35 text-white'
                          : 'wc-accent-btn hover:brightness-110 text-white'
                      }`}
                    >
                      {isFollowing ? (
                        <>
                          <UserCheck className="w-4 h-4 text-emerald-400" />
                          {t('profile.subscribed')}
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          {t('profile.subscribe')}
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <>
                    <Tooltip label={t('profile.editProfileTitle')}><button
                      type="button"
                      aria-label={t('profile.editProfileTitle')}
                      onClick={onEditProfile}
                      className="h-9 px-3.5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" /> {t('profile.editProfileButton')}
                    </button></Tooltip>
                    <Tooltip label={t('profile.imagesButton')}><button
                      type="button"
                      aria-label={t('profile.imagesButton')}
                      onClick={onOpenAuthModal}
                      className="h-9 px-3 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> {t('profile.imagesButton')}
                    </button></Tooltip>
                  </>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* 2. Статистика: отдельные ячейки-переходы во вкладки */}
        <div className="grid grid-cols-2 @[560px]:grid-cols-3 @[1200px]:grid-cols-6 auto-rows-fr gap-2.5" role="group" aria-label={t('profile.statsGroup')}>
          {[
            { key: 'followers', tab: 'followers' as ProfileTab, noun: 'common.wordsFollowers' as const, count: user.followers_count ?? followers.items.length },
            { key: 'followings', tab: 'followings' as ProfileTab, noun: 'common.wordsFollowings' as const, count: user.followings_count ?? followings.items.length },
            { key: 'tracks', tab: 'tracks' as ProfileTab, noun: 'common.wordsTracks' as const, count: user.track_count ?? tracks.items.length },
            { key: 'likes', tab: 'likes' as ProfileTab, noun: 'common.wordsLikes' as const, count: user.likes_count ?? likes.items.length },
            { key: 'playlists', tab: 'playlists' as ProfileTab, noun: 'common.wordsPlaylists' as const, count: user.playlist_count ?? playlists.length },
            { key: 'reposts', tab: 'reposts' as ProfileTab, noun: 'common.wordsReposts' as const, count: user.reposts_count ?? reposts.items.length },
          ].map((cell) => {
            const parts = formatStatParts(cell.count, cell.noun);
            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => setTab(cell.tab)}
                aria-label={formatStatCount(cell.count, cell.noun)}
                className="h-full min-w-0 rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_6%,var(--bg-elevated))] p-3 @[560px]:p-4 flex flex-col items-start justify-center text-left hover:bg-[color-mix(in_srgb,var(--wc-accent)_13%,var(--bg-elevated))] hover:border-white/20 transition cursor-pointer"
              >
                <span className="block text-lg @[560px]:text-2xl font-bold text-white tabular-nums leading-none">
                  {parts.num}
                </span>
                <span className="mt-1.5 block max-w-full text-left text-[10px] leading-snug break-words text-[color:var(--text-muted)]">
                  {parts.word}
                </span>
              </button>
            );
          })}
        </div>

        {/* 3. О себе */}
        {user.description?.trim() ? (
          <section className="rounded-3xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_5%,var(--bg-elevated))] p-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">{t('profile.aboutTitle')}</h2>
            <p className="mt-2 text-sm text-zinc-200 whitespace-pre-line leading-relaxed break-words">
              {user.description}
            </p>
          </section>
        ) : isOwnProfile ? (
          <section className="rounded-3xl border border-dashed border-white/15 bg-transparent p-5 flex flex-col items-start gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">{t('profile.aboutTitle')}</h2>
            <p className="text-xs text-[color:var(--text-muted)]">{t('profile.aboutEmptyOwn')}</p>
            <button
              type="button"
              onClick={onEditProfile}
              className="h-8 px-4 rounded-lg bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_28%,transparent)] border border-white/10 text-xs font-medium text-white transition cursor-pointer"
            >
              {t('profile.aboutEmptyCta')}
            </button>
          </section>
        ) : null}

        {/* 4. Топ треки и Последние релизы */}
        <div className="grid grid-cols-1 @[980px]:grid-cols-2 gap-4">
          <section className="rounded-3xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_5%,var(--bg-elevated))] p-4 @[560px]:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">
                <TrendingUp className="w-4 h-4 wc-accent-light" />
                {t('profile.topTracksTitle')}
              </h2>
              {allTopTracks.length > 5 && (
                <button
                  type="button"
                  onClick={() => setTab('tracks')}
                  className="h-7 px-2.5 rounded-lg text-[11px] font-medium text-zinc-300 hover:text-white bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] transition cursor-pointer shrink-0"
                >
                  {t('profile.showAll')}
                </button>
              )}
            </div>
            {topTracks.length === 0 ? (
              <div className="py-8 flex flex-col items-center text-center gap-2">
                <ListMusic className="w-6 h-6 text-[color:var(--text-muted)]" />
                <p className="text-xs text-[color:var(--text-muted)] max-w-xs">{t('profile.topTracksEmpty')}</p>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {topTracks.map((track) => renderMiniTrackRow(track, 'top', topTracks))}
              </ul>
            )}
          </section>

          <section className="rounded-3xl border border-white/10 bg-[color-mix(in_srgb,var(--wc-accent)_5%,var(--bg-elevated))] p-4 @[560px]:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">
                <Clock className="w-4 h-4 shrink-0 wc-accent-light" />
                <span className="truncate">{t('profile.recentTitle')}</span>
              </h2>
              {allRecentTracks.length > 5 && (
                <button
                  type="button"
                  onClick={() => setTab('tracks')}
                  className="h-7 px-2.5 rounded-lg text-[11px] font-medium text-zinc-300 hover:text-white bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] transition cursor-pointer shrink-0"
                >
                  {t('profile.showAll')}
                </button>
              )}
            </div>
            <p className="mt-1.5 flex items-center gap-1 text-[10px] text-[color:var(--text-muted)]">
              <CalendarDays className="w-3 h-3 shrink-0" />
              {t('profile.recentDateRule')}
            </p>
            {recentTracks.length === 0 ? (
              <div className="py-8 flex flex-col items-center text-center gap-2">
                <Clock className="w-6 h-6 text-[color:var(--text-muted)]" />
                <p className="text-xs text-[color:var(--text-muted)] max-w-xs">{t('profile.recentEmpty')}</p>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {recentTracks.map((track) => renderMiniTrackRow(track, 'recent', recentTracks))}
              </ul>
            )}
          </section>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.07] pb-3">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-8 px-3.5 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                  active
                    ? 'wc-accent-btn text-white'
                    : 'bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] text-zinc-400 hover:text-white hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)]'
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-md tabular-nums ${
                      active ? 'bg-black/20 text-white' : 'bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] text-zinc-300'
                    }`}
                  >
                    {formatCompactNumber(item.count)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Content */}
        {tab === 'tracks' && (
          <>
            <TrackList
              onDislike={onDislike}
              rows={trackRows}
              currentTrackId={currentTrackId}
              isPlaying={isPlaying}
              likedSet={likedSet}
              repostedSet={repostedSet}
              density={density}
              accentColor={accentColor}
              onPlayTrack={onPlayTrack}
              onTogglePlayPause={onTogglePlayPause}
              onToggleLike={onToggleLike}
              onToggleRepost={onToggleRepost}
              onAddToPlaylist={onAddToPlaylist}
              onAddToQueue={onAddToQueue}
              onOpenArtist={onOpenArtist}
              onOpenTrack={onOpenTrack}
              onOpenLyrics={onOpenLyrics}
              emptyTitle={t('profile.emptyTracksTitle')}
              emptySubtitle={t('profile.emptyTracksSubtitle')}
            />
            <InfiniteScrollSentinel
              hasMore={Boolean(tracks.nextHref)}
              loading={loadingMore}
              onLoadMore={onLoadMoreTracks}
            />
          </>
        )}

        {tab === 'playlists' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {playlists.length === 0 ? (
              <div className="col-span-full py-12 text-center text-xs text-[color:var(--text-muted)] rounded-2xl border border-white/[0.05] bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)]">
                {t('profile.emptyPlaylists')}
              </div>
            ) : (
              playlists.map((pl) => {
                const cover = getHighResArtwork(pl.artwork_url, null, 300) || getHighResArtwork(pl.tracks?.find((t) => t.artwork_url)?.artwork_url, null, 300);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onOpenPlaylist(pl)}
                    className="group p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] border border-white/[0.07] flex items-center gap-3 text-left transition cursor-pointer"
                  >
                    <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-zinc-800 shrink-0">
                      {cover ? (
                        <ArtworkImage
                          src={cover}
                          alt=""
                          fallbackText={pl.title}
                          className="w-full h-full"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <ListMusic className="w-6 h-6 text-[color:var(--text-muted)]" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                        <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <Tooltip label={pl.title} className="w-full min-w-0"><div className="text-xs font-semibold text-white truncate">{pl.title}</div></Tooltip>
                      <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {pl.track_count} {t('profile.tracksWord')}
                        {pl.likes_count ? ` · ${formatCompactNumber(pl.likes_count)} ♥` : ''}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}

        {tab === 'likes' && (
          <>
            <TrackList
              onDislike={onDislike}
              rows={likeRows}
              currentTrackId={currentTrackId}
              isPlaying={isPlaying}
              likedSet={likedSet}
              repostedSet={repostedSet}
              density={density}
              accentColor={accentColor}
              onPlayTrack={onPlayTrack}
              onTogglePlayPause={onTogglePlayPause}
              onToggleLike={onToggleLike}
              onToggleRepost={onToggleRepost}
              onAddToPlaylist={onAddToPlaylist}
              onAddToQueue={onAddToQueue}
              onOpenArtist={onOpenArtist}
              onOpenTrack={onOpenTrack}
              onOpenLyrics={onOpenLyrics}
              emptyTitle={t('profile.emptyLikesTitle')}
              emptySubtitle={t('profile.emptyLikesSubtitle')}
            />
            <InfiniteScrollSentinel
              hasMore={Boolean(likes.nextHref)}
              loading={loadingMore}
              onLoadMore={onLoadMoreLikes}
            />
          </>
        )}

        {tab === 'reposts' && (
          <>
            <TrackList
              onDislike={onDislike}
              rows={repostRows}
              currentTrackId={currentTrackId}
              isPlaying={isPlaying}
              likedSet={likedSet}
              repostedSet={repostedSet}
              density={density}
              accentColor={accentColor}
              onPlayTrack={onPlayTrack}
              onTogglePlayPause={onTogglePlayPause}
              onToggleLike={onToggleLike}
              onToggleRepost={onToggleRepost}
              onAddToPlaylist={onAddToPlaylist}
              onAddToQueue={onAddToQueue}
              onOpenArtist={onOpenArtist}
              onOpenTrack={onOpenTrack}
              onOpenLyrics={onOpenLyrics}
              emptyTitle={t('profile.emptyRepostsTitle')}
              emptySubtitle={t('profile.emptyRepostsSubtitle')}
            />
            <InfiniteScrollSentinel
              hasMore={Boolean(reposts.nextHref)}
              loading={loadingMore}
              onLoadMore={onLoadMoreReposts}
            />
          </>
        )}

        {tab === 'followers' && (
          <div className="space-y-4">{renderPersonList('followers')}</div>
        )}

        {tab === 'followings' && (
          <div className="space-y-4">{renderPersonList('followings')}</div>
        )}
      </div>
    );
  }
);
