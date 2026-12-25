import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { ScTrack } from '../../shared/types';
import { TrackActionMenu } from './TrackActionMenu';

export interface TrackMenuApi {
  /**
   * Открывает контекстное меню трека в точке курсора.
   * preventDefault() и stopPropagation() делает сам вызов — обработчик можно вешать прямо на элемент.
   * `list` — контекст «играть из этого списка» (по умолчанию только сам трек).
   */
  openTrackMenu: (event: { clientX: number; clientY: number; preventDefault?: () => void; stopPropagation?: () => void }, track: ScTrack, list?: ScTrack[]) => void;
}

const TrackMenuContext = createContext<TrackMenuApi | null>(null);

/**
 * Доступ к глобальному контекстному меню трека (ПКМ).
 * Возвращает null вне провайдера (например, в тестах или в мини-плеере) — RMB тогда просто не перехватывается.
 */
export function useTrackMenu(): TrackMenuApi | null {
  return useContext(TrackMenuContext);
}

interface TrackMenuState {
  track: ScTrack;
  list: ScTrack[];
  x: number;
  y: number;
}

export interface TrackMenuProviderProps {
  currentTrackId?: number;
  isPlaying: boolean;
  likedSet: Set<number>;
  repostedSet?: Set<number>;
  onTogglePlayPause: () => void;
  onPlayTrack: (track: ScTrack, list: ScTrack[]) => void;
  onToggleLike: (track: ScTrack) => void;
  onToggleRepost?: (track: ScTrack) => void;
  onAddToQueue: (track: ScTrack, where?: 'next' | 'last') => void;
  onDislike?: (track: ScTrack) => void;
  onAddToPlaylist?: (track: ScTrack) => void;
  onOpenArtist?: (userId: number) => void;
  onOpenLyrics?: (track: ScTrack) => void;
  onSendToMessage?: (track: ScTrack) => void;
  children: React.ReactNode;
}

/**
 * Глобальное контекстное меню трека. Монтируется один раз в App; любой компонент внутри
 * может вызвать useTrackMenu() и повесить onContextMenu на элемент с треком.
 * Используется там, где трек отрисован вне TrackList (карточки, уведомления, подсказки поиска и т.п.).
 */
export const TrackMenuProvider: React.FC<TrackMenuProviderProps> = ({
  currentTrackId,
  isPlaying,
  likedSet,
  repostedSet,
  onTogglePlayPause,
  onPlayTrack,
  onToggleLike,
  onToggleRepost,
  onAddToQueue,
  onDislike,
  onAddToPlaylist,
  onOpenArtist,
  onOpenLyrics,
  onSendToMessage,
  children,
}) => {
  const [menu, setMenu] = useState<TrackMenuState | null>(null);

  const openTrackMenu = useCallback<TrackMenuApi['openTrackMenu']>((event, track, list) => {
    event.preventDefault?.();
    event.stopPropagation?.();
    const menuW = 246;
    const menuH = 440;
    const clampedX = Math.max(8, Math.min(event.clientX, window.innerWidth - menuW - 8));
    const clampedY = Math.max(8, Math.min(event.clientY, window.innerHeight - menuH - 8));
    setMenu({ track, list: list && list.length ? list : [track], x: clampedX, y: clampedY });
  }, []);

  const api = useMemo<TrackMenuApi>(() => ({ openTrackMenu }), [openTrackMenu]);

  const menuTrack = menu?.track ?? null;
  const isCurrent = menuTrack ? menuTrack.id === currentTrackId : false;
  const menuIsPlaying = isCurrent && isPlaying;
  const menuIsLiked = menuTrack ? likedSet.has(menuTrack.id) : false;
  const menuIsReposted = menuTrack ? (repostedSet?.has(menuTrack.id) ?? false) : false;

  return (
    <TrackMenuContext.Provider value={api}>
      {children}
      {menu && menuTrack && (
        <TrackActionMenu
          track={menuTrack}
          x={menu.x}
          y={menu.y}
          liked={menuIsLiked}
          reposted={menuIsReposted}
          playing={menuIsPlaying}
          onClose={() => setMenu(null)}
          onPlay={() => (isCurrent ? onTogglePlayPause() : onPlayTrack(menuTrack, menu.list))}
          onLike={() => onToggleLike(menuTrack)}
          onRepost={onToggleRepost ? () => onToggleRepost(menuTrack) : undefined}
          onNext={() => onAddToQueue(menuTrack, 'next')}
          onQueue={() => onAddToQueue(menuTrack, 'last')}
          onDislike={onDislike ? () => onDislike(menuTrack) : undefined}
          onPlaylist={onAddToPlaylist ? () => onAddToPlaylist(menuTrack) : undefined}
          onArtist={onOpenArtist && menuTrack.user?.id ? () => onOpenArtist(menuTrack.user!.id) : undefined}
          onLyrics={onOpenLyrics ? () => onOpenLyrics(menuTrack) : undefined}
          onSendToMessage={onSendToMessage ? () => onSendToMessage(menuTrack) : undefined}
        />
      )}
    </TrackMenuContext.Provider>
  );
};

type TrackRmbButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Трек под ПКМ; если не задан — кнопка ведёт себя как обычная. */
  track?: ScTrack | null;
  /** Контекст «играть из списка» для команды «Воспроизвести». */
  trackList?: ScTrack[];
};

/**
 * Обычная кнопка, у которой ПКМ открывает контекстное меню трека.
 * Нужна там, где нельзя вызвать хук (например, инлайновая разметка в App).
 */
export const TrackRmbButton: React.FC<TrackRmbButtonProps> = ({ track, trackList, onContextMenu, ...rest }) => {
  const menu = useTrackMenu();
  return (
    <button
      type="button"
      {...rest}
      onContextMenu={(event) => {
        if (track && menu) menu.openTrackMenu(event, track, trackList);
        onContextMenu?.(event);
      }}
    />
  );
};

type TrackRmbSpanProps = React.HTMLAttributes<HTMLSpanElement> & {
  /** Трек под ПКМ; если не задан — span ведёт себя как обычный. */
  track?: ScTrack | null;
  /** Контекст «играть из списка» для команды «Воспроизвести». */
  trackList?: ScTrack[];
};

/**
 * Span с контекстным меню трека по ПКМ — для вложенности внутрь <button> (валидный HTML, в отличие от кнопок внутри кнопок).
 */
export const TrackRmbSpan: React.FC<TrackRmbSpanProps> = ({ track, trackList, onContextMenu, ...rest }) => {
  const menu = useTrackMenu();
  return (
    <span
      {...rest}
      onContextMenu={(event) => {
        if (track && menu) menu.openTrackMenu(event, track, trackList);
        onContextMenu?.(event);
      }}
    />
  );
};
