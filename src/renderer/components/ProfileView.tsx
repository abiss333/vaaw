import React, { memo } from 'react';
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
} from 'lucide-react';
import type { ScTrack, ScUser, ScUserProfileData } from '../../shared/types';
import { formatStatCount, formatStatParts, getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { t } from '../../i18n';
import { formatDate } from '../../i18n/intl';
import { pickTrackDate, sortByTrackDateDesc } from '../../shared/track';
import { Tooltip } from './Tooltip';

export type ProfileTab = 'tracks' | 'playlists' | 'likes' | 'reposts' | 'followers' | 'followings';

interface ProfileViewProps {
  profile: ScUserProfileData | null;
  loading: boolean;
  isOwnProfile: boolean;
  isFollowing: boolean;
  followBusy?: boolean;
  currentTrackId?: number;
  isPlaying: boolean;
  onToggleFollow: (userId: number, follow: boolean) => void;
  onOpenAuthModal: () => void;
  onEditProfile: () => void;
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onTogglePlayPause: () => void;
  onOpenTrack?: (track: ScTrack) => void;
  onMessageUser?: (user: ScUser) => void;
  /** Открыть отдельную страницу раздела профиля (треки/лайки/подписчики…). */
  onOpenSection: (section: ProfileTab) => void;
}

export const ProfileView: React.FC<ProfileViewProps> = memo(
  ({
    profile,
    loading,
    isOwnProfile,
    isFollowing,
    followBusy = false,
    currentTrackId,
    isPlaying,
    onToggleFollow,
    onOpenAuthModal,
    onEditProfile,
    onPlayTrack,
    onTogglePlayPause,
    onOpenTrack,
    onMessageUser,
    onOpenSection,
  }) => {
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

    const { user, tracks } = profile;
    const avatar = getHighResArtwork(user.avatar_url, 300);
    const banner = (Array.isArray(user.visuals) ? user.visuals : user.visuals?.visuals)?.[0]?.visual_url;
    const location = [user.city, user.country_code].filter(Boolean).join(', ');
    const isVerified = Boolean(user.verified || user.badges?.verified);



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
      const art = getHighResArtwork(track.artwork_url, 300);
      const isCurrent = currentTrackId === track.id;
      const isCurrentPlaying = isCurrent && isPlaying;
      const dateParts = pickTrackDate(track);
      const plays = track.playback_count;
      return (
        <li key={track.id}>
          <div className="group flex h-12 items-center gap-3 px-1 rounded-2xl border border-transparent hover:border-white/[0.06] hover:bg-[color-mix(in_srgb,var(--wc-accent)_8%,transparent)] transition">
            <div className="relative w-9 h-9 shrink-0">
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
        <header className="glass relative overflow-hidden rounded-[var(--radius-panel)]">
          <div className="profile-banner-mask relative h-28 @[560px]:h-36 @[1100px]:h-44">
            {banner ? (
              <ArtworkImage
                src={banner}
                alt=""
                fallbackText={user.username}
                loading="eager"
                fallbackMode="gradient"
                imgObjectPosition="50% 35%"
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(120%_140%_at_20%_0%,color-mix(in_srgb,var(--wc-accent)_45%,transparent),transparent_60%),radial-gradient(120%_140%_at_85%_10%,color-mix(in_srgb,var(--wc-accent)_25%,transparent),transparent_55%)]"
              />
            )}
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
                  <Tooltip label={user.username} className="w-full min-w-0"><h1 className="text-xl @[560px]:text-2xl @[1100px]:text-[2.5rem] font-bold text-white truncate">{user.username}</h1></Tooltip>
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

        {/* О себе: компактный блок; пустое био чужого профиля не показываем,
            у своего — подсказку с кнопкой заполнения. */}
        {user.description?.trim() || isOwnProfile ? (
          <section className="glass rounded-[var(--radius-panel)] px-4 py-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">{t('profile.aboutTitle')}</h2>
            {user.description?.trim() ? (
              <p className="mt-1 text-sm text-zinc-200 whitespace-pre-line leading-relaxed break-words">
                {user.description}
              </p>
            ) : (
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="min-w-[12rem] flex-1 text-sm text-[color:var(--text-muted)]">{t('profile.aboutEmptyOwn')}</p>
                <button
                  type="button"
                  onClick={onEditProfile}
                  className="h-8 px-3 rounded-xl text-[11px] font-semibold text-zinc-100 wc-pill wc-pill--chip transition cursor-pointer shrink-0"
                >
                  {t('profile.aboutEmptyCta')}
                </button>
              </div>
            )}
          </section>
        ) : null}

        {/* Статистика: карточка открывает отдельную страницу раздела (блок D) */}
        <div className="profile-stats" role="group" aria-label={t('profile.statsGroup')}>
          {[
            { key: 'followers', tab: 'followers' as ProfileTab, noun: 'common.wordsFollowers' as const, count: user.followers_count ?? 0 },
            { key: 'followings', tab: 'followings' as ProfileTab, noun: 'common.wordsFollowings' as const, count: user.followings_count ?? 0 },
            { key: 'tracks', tab: 'tracks' as ProfileTab, noun: 'common.wordsTracks' as const, count: user.track_count ?? tracks.items.length },
            { key: 'likes', tab: 'likes' as ProfileTab, noun: 'common.wordsLikes' as const, count: user.likes_count ?? 0 },
            { key: 'playlists', tab: 'playlists' as ProfileTab, noun: 'common.wordsPlaylists' as const, count: user.playlist_count ?? 0 },
            { key: 'reposts', tab: 'reposts' as ProfileTab, noun: 'common.wordsReposts' as const, count: user.reposts_count ?? 0 },
          ].map((cell) => {
            const parts = formatStatParts(cell.count, cell.noun);
            return (
              <button
                key={cell.key}
                type="button"
                onClick={() => onOpenSection(cell.tab)}
                aria-label={formatStatCount(cell.count, cell.noun)}
                className="profile-stats-seg glass min-w-0 rounded-[var(--radius-row)] flex items-center justify-center gap-1.5 px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wc-accent)] transition cursor-pointer"
              >
                <span className="shrink-0 text-xl font-bold text-white tabular-nums leading-tight">
                  {parts.num}
                </span>
                <span className="min-w-0 truncate text-xs leading-snug text-[color:var(--text-secondary)]">
                  {parts.word}
                </span>
              </button>
            );
          })}
        </div>

        {/* Топ треки и Последние релизы */}
        <div className="grid grid-cols-1 @[980px]:grid-cols-2 gap-4 items-start">
          <section className="glass rounded-[var(--radius-panel)] p-4">
            <div className="flex h-9 items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">
                <TrendingUp className="w-4 h-4 wc-accent-light" />
                {t('profile.topTracksTitle')}
              </h2>
              {allTopTracks.length > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenSection('tracks')}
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

          <section className="glass rounded-[var(--radius-panel)] p-4">
            <div className="flex h-9 items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[color:var(--text-muted)]">
                <Clock className="w-4 h-4 shrink-0 wc-accent-light" />
                <span className="truncate">{t('profile.recentTitle')}</span>
              </h2>
              {allRecentTracks.length > 5 && (
                <button
                  type="button"
                  onClick={() => onOpenSection('tracks')}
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

      </div>
    );
  }
);
