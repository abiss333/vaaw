/**
 * Схлопывание дублей в ленте SoundCloud («Моя лента»).
 * /stream отдаёт одну и ту же запись и как исходный пост, и как репосты
 * нескольких читаемых авторов — в UI это выглядело как повторяющийся трек.
 */
import type { ScStreamItem, ScTrack } from './types';
import { t } from '../i18n';

export interface FeedRow {
  track: ScTrack;
  /** Например «Репост · kritastic, wyl +2». У исходных постов — undefined. */
  badgeText?: string;
}

export function dedupeFeedReposts(items: readonly ScStreamItem[]): FeedRow[] {
  const byTrackId = new Map<number, { track: ScTrack; reposters: string[] }>();
  for (const item of items) {
    const track = item?.track;
    if (!track?.id) continue;
    const reposter = item.type === 'track-repost' ? item.user?.username : undefined;
    const existing = byTrackId.get(track.id);
    if (existing) {
      if (reposter && !existing.reposters.includes(reposter)) {
        existing.reposters.push(reposter);
      }
      continue;
    }
    byTrackId.set(track.id, { track, reposters: reposter ? [reposter] : [] });
  }
  return Array.from(byTrackId.values()).map(({ track, reposters }) => ({
    track,
    badgeText:
      reposters.length > 0
        ? t('shared.repostBadge', { users: `${reposters.slice(0, 2).join(', ')}${reposters.length > 2 ? ` +${reposters.length - 2}` : ''}` })
        : undefined,
  }));
}
