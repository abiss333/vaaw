import React, { memo, useEffect, useMemo } from 'react';
import { ArrowLeft, CheckCircle2, ListMusic, Play, UserCheck, UserPlus, Users } from 'lucide-react';
import type { PaginatedResult, ScPlaylist, ScTrack, ScUser, ScUserProfileData } from '../../shared/types';
import { formatCompactNumber, getHighResArtwork } from '../utils/format';
import { InfiniteScrollSentinel } from './InfiniteScrollSentinel';
import { TrackList } from './TrackList';
import { ArtworkImage } from './ArtworkImage';
import { Tooltip } from './Tooltip';
import { t } from '../../i18n';
import type { ProfileTab } from './ProfileView';

interface ProfileSectionViewProps {
  section: ProfileTab;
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
  currentTrackId?: number;
  isPlaying: boolean;
  likedSet: Set<number>;
  repostedSet: Set<number>;
  density?: 'comfortable' | 'compact';
  accentColor?: string;
  /** Вернуться на обзор профиля (кнопка «Назад»; ESC обрабатывает App). */
  onBack: () => void;
  onToggleFollow: (userId: number, follow: boolean) => void;
  onDislike: (track: ScTrack) => void;
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onTogglePlayPause: () => void;
  onToggleLike: (track: ScTrack) => void;
  onToggleRepost: (track: ScTrack) => void;
  onAddToPlaylist: (track: ScTrack) => void;
  onAddToQueue: (track: ScTrack) => void;
  onOpenArtist: (userId: number) => void;
  onOpenTrack?: (track: ScTrack) => void;
  onOpenLyrics?: (track: ScTrack) => void;
  onOpenPlaylist: (playlist: ScPlaylist) => void;
  onLoadMoreTracks: () => void;
  onLoadMoreLikes: () => void;
  onLoadMoreReposts: () => void;
  onEnsureFollowers: () => void;
  onLoadMoreFollowers: () => void;
  onEnsureFollowings: () => void;
  onLoadMoreFollowings: () => void;
}

const SECTION_TITLE_KEY: Record<ProfileTab, string> = {
  tracks: 'library.tracksSection',
  playlists: 'library.playlistsSection',
  likes: 'profile.tabLikes',
  reposts: 'profile.tabReposts',
  followers: 'profile.tabFollowers',
  followings: 'profile.tabFollowings',
};

/** Заголовок раздела профиля (используется и в хлебных крошках App). */
export function profileSectionTitleKey(section: ProfileTab): string {
  return SECTION_TITLE_KEY[section];
}

/**
 * Отдельная страница раздела профиля (блок D): списки и пагинация переиспользуются
 * из обзора (TrackList / InfiniteScrollSentinel / сетки), код списков не дублируется.
 */
export const ProfileSectionView: React.FC<ProfileSectionViewProps> = memo(
  ({
    section,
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
    currentTrackId,
    isPlaying,
    likedSet,
    repostedSet,
    density = 'comfortable',
    accentColor = '#ff5500',
    onBack,
    onToggleFollow,
    onDislike,
    onPlayTrack,
    onTogglePlayPause,
    onToggleLike,
    onToggleRepost,
    onAddToPlaylist,
    onAddToQueue,
    onOpenArtist,
    onOpenTrack,
    onOpenLyrics,
    onOpenPlaylist,
    onLoadMoreTracks,
    onLoadMoreLikes,
    onLoadMoreReposts,
    onEnsureFollowers,
    onLoadMoreFollowers,
    onEnsureFollowings,
    onLoadMoreFollowings,
  }) => {
    // Lazy-load первой страницы подписчиков/подписок при открытии раздела
    useEffect(() => {
      if (section === 'followers' && profile?.user.id && !followersLoaded && !loadingFollowers) {
        onEnsureFollowers();
      }
    }, [section, profile?.user.id, followersLoaded, loadingFollowers, onEnsureFollowers]);

    useEffect(() => {
      if (section === 'followings' && profile?.user.id && !followingsLoaded && !loadingFollowings) {
        onEnsureFollowings();
      }
    }, [section, profile?.user.id, followingsLoaded, loadingFollowings, onEnsureFollowings]);

    const rawTracks = profile?.tracks.items;
    const rawLikes = profile?.likes.items;
    const rawReposts = profile?.reposts.items;

    const trackRows = useMemo(
      () => (rawTracks || []).map((track) => ({ track })),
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
          .filter((track): track is ScTrack => Boolean(track?.id))
          .map((track) => ({ track, badgeText: t('profile.badgeRepost') })),
      [rawReposts]
    );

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
              const pAvatar = getHighResArtwork(person.avatar_url, 300);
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

    const title = t(SECTION_TITLE_KEY[section] as Parameters<typeof t>[0]);

    return (
      <div className="profile-surface @container space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('player.back')}
            className="h-9 px-3.5 rounded-xl bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_26%,transparent)] border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wc-accent)] shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('player.back')}
          </button>
          <h1 className="min-w-0 text-lg @[560px]:text-xl font-bold text-white truncate">{title}</h1>
        </div>

        {!profile && loading && (
          <div className="py-24 text-center text-xs text-zinc-400">
            {t('profile.loadingProfile')}
          </div>
        )}

        {profile && section === 'tracks' && (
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
              hasMore={Boolean(profile.tracks.nextHref)}
              loading={loadingMore}
              onLoadMore={onLoadMoreTracks}
            />
          </>
        )}

        {profile && section === 'playlists' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {profile.playlists.length === 0 ? (
              <div className="col-span-full py-12 text-center text-xs text-[color:var(--text-muted)] rounded-2xl border border-white/[0.05] bg-[color-mix(in_srgb,var(--wc-accent)_4%,transparent)]">
                {t('profile.emptyPlaylists')}
              </div>
            ) : (
              profile.playlists.map((pl) => {
                const cover = getHighResArtwork(pl.artwork_url, 300) || getHighResArtwork(pl.tracks?.find((track) => track.artwork_url)?.artwork_url, 300);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => onOpenPlaylist(pl)}
                    className="group p-3 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_16%,transparent)] border border-white/[0.07] flex items-center gap-3 text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wc-accent)]"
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

        {profile && section === 'likes' && (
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
              hasMore={Boolean(profile.likes.nextHref)}
              loading={loadingMore}
              onLoadMore={onLoadMoreLikes}
            />
          </>
        )}

        {profile && section === 'reposts' && (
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
              hasMore={Boolean(profile.reposts.nextHref)}
              loading={loadingMore}
              onLoadMore={onLoadMoreReposts}
            />
          </>
        )}

        {section === 'followers' && (
          <div className="space-y-4">{renderPersonList('followers')}</div>
        )}

        {section === 'followings' && (
          <div className="space-y-4">{renderPersonList('followings')}</div>
        )}
      </div>
    );
  }
);
