import React, { forwardRef } from 'react';
import type { ScTrack } from '../../shared/types';

/**
 * Кликабельные имена сущностей (этап 6): имя артиста — ссылка на профиль
 * пользователя, название трека — на страницу трека.
 *
 * Ссылка — <button type="button"> без фона: подчёркивание при наведении,
 * акцентное кольцо при фокусе с клавиатуры. Клик (и Enter/Space) не всплывает
 * к родительской строке: строка уже сделала своё действие (играть/выбрать),
 * а переход по имени — отдельное.
 *
 * Без id (>0) или без обработчика — обычный <span>: имя остаётся текстом.
 * Ссылки нельзя вкладывать в <button>: интерактивные строки, содержащие
 * имена, переводятся в div role="button" tabIndex={0} с Enter/Space
 * (паттерн — строки TrackList), а обработчик клавиш строки смотрит только
 * события с целью на самой строке (target === currentTarget).
 *
 * Обрезка (truncate) задаётся на месте вызова в className — у каждого
 * контекста была своя прежняя обрезка, ломать её здесь нельзя.
 */
const LINK_CLASS =
  'text-left hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wc-accent)] rounded cursor-pointer';

const stopKeys = (event: React.KeyboardEvent) => {
  // Enter/Space на кнопке и так вызовут click; гасим всплытие клавиши,
  // чтобы обработчики строки (div role="button") её не подхватили.
  if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
};

export interface UserLinkProps {
  /** Id пользователя; без положительного id — обычный текст. */
  userId?: number | null;
  /** Открыть профиль пользователя (→ { type: 'profile', userId }). */
  onOpen?: (userId: number) => void;
  /** aria-label кнопки (когда у прежней кнопки он был — не теряем). */
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

export const UserLink = forwardRef<HTMLButtonElement, UserLinkProps>(function UserLink(
  { userId, onOpen, ariaLabel, className, style, children },
  ref
) {
  const clickable = typeof userId === 'number' && userId > 0 && typeof onOpen === 'function';
  if (!clickable) {
    return (
      <span ref={ref as unknown as React.Ref<HTMLSpanElement>} className={className} style={style}>
        {children}
      </span>
    );
  }
  return (
    <button
      ref={ref}
      type="button"
      aria-label={ariaLabel}
      className={className ? `${LINK_CLASS} ${className}` : LINK_CLASS}
      style={style}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(userId);
      }}
      onKeyDown={stopKeys}
    >
      {children}
    </button>
  );
});

export interface TrackLinkProps {
  /** Трек целиком (предпочтительно) или только его id. */
  track?: ScTrack | null;
  trackId?: number | null;
  /** Открыть страницу трека по объекту трека. */
  onOpenTrack?: (track: ScTrack) => void;
  /** Открыть страницу трека по id (→ { type: 'track', trackId }). */
  onOpenTrackId?: (trackId: number) => void;
  /** data-track-title для селекторов (как у кнопок названий в TrackList). */
  dataTrackTitle?: boolean;
  /** aria-label кнопки (когда у прежней кнопки он был — не теряем). */
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

export const TrackLink = forwardRef<HTMLButtonElement, TrackLinkProps>(function TrackLink(
  { track, trackId, onOpenTrack, onOpenTrackId, dataTrackTitle = false, ariaLabel, className, style, children },
  ref
) {
  const idFromTrack =
    track && typeof track.id === 'number' && track.id > 0 ? track.id : null;
  const effectiveId =
    idFromTrack ?? (typeof trackId === 'number' && trackId > 0 ? trackId : null);
  const byTrack = !!track && typeof onOpenTrack === 'function';
  const byId = effectiveId != null && typeof onOpenTrackId === 'function';
  if (!byTrack && !byId) {
    return (
      <span ref={ref as unknown as React.Ref<HTMLSpanElement>} className={className} style={style}>
        {children}
      </span>
    );
  }
  return (
    <button
      ref={ref}
      type="button"
      aria-label={ariaLabel}
      data-track-title={dataTrackTitle || undefined}
      className={className ? `${LINK_CLASS} ${className}` : LINK_CLASS}
      style={style}
      onClick={(event) => {
        event.stopPropagation();
        if (byTrack) onOpenTrack(track);
        else if (effectiveId != null && onOpenTrackId) onOpenTrackId(effectiveId);
      }}
      onKeyDown={stopKeys}
    >
      {children}
    </button>
  );
});
