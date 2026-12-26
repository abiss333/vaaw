import React, { useEffect, useMemo, useState } from 'react';
import { Check, ExternalLink, Loader2, Play, Share2 } from 'lucide-react';
import type { ScMessageTrackAttachment, ScTrack } from '../../shared/types';
import { formatDuration, getHighResArtwork } from '../utils/format';
import { isSafeExternalUrl } from '../../shared/externalUrl';
import { isTrustedSoundCloudUrl } from '../../shared/soundcloudUrl';
import { ArtworkImage } from './ArtworkImage';
import { t } from '../../i18n';
import { Tooltip } from './Tooltip';
import { TrackLink, UserLink } from './EntityLink';

export interface MessageTrackCardProps {
  attachment: ScMessageTrackAttachment;
  onPlayTrack: (track: ScTrack) => void;
  /** Ленивый resolve пермалинка (демо-мост или реальный API). Внедряется для тестов. */
  onResolveTrack: (url: string) => Promise<ScTrack | null>;
  /** Открыть внутриприложенную страницу трека по клику на название. */
  onOpenTrack?: (track: ScTrack) => void;
  /** Открыть профиль артиста по клику на имя (этап 6). */
  onOpenUser?: (userId: number) => void;
}

// Одна ссылка трека не резолвится дважды за сессию — кэш промисов на уровне модуля.
const resolveCache = new Map<string, Promise<ScTrack | null>>();

function resolveWithCache(
  url: string,
  resolve: (url: string) => Promise<ScTrack | null>
): Promise<ScTrack | null> {
  const cached = resolveCache.get(url);
  if (cached) return cached;
  const pending = resolve(url).catch(() => null);
  resolveCache.set(url, pending);
  return pending;
}

/** Только для тестов: очистить модульный кэш resolve. */
export function clearMessageTrackResolveCache(): void {
  resolveCache.clear();
}

type CardState = 'loading' | 'ready' | 'failed';

/**
 * Карточка трека в пузыре переписки. Название/обложка/длительность — из локального
 * вложения (отправка из клиента) либо из ленивого resolve ссылки. Если resolve не
 * дал трек — показываем рабочую ссылку «Открыть на SoundCloud», вместо сломанной карточки.
 */
export const MessageTrackCard: React.FC<MessageTrackCardProps> = ({
  attachment,
  onPlayTrack,
  onResolveTrack,
  onOpenTrack,
  onOpenUser,
}) => {
  const permalink = attachment.permalinkUrl ?? null;
  const [resolved, setResolved] = useState<ScTrack | null>(null);
  const [state, setState] = useState<CardState>(() =>
    attachment.trackId != null && attachment.title ? 'ready' : permalink ? 'loading' : 'failed'
  );

  useEffect(() => {
    let cancelled = false;
    if (!permalink) {
      // Локальное вложение без ссылки (демо): действий не будет, но данные свои.
      setState(attachment.trackId != null && attachment.title ? 'ready' : 'failed');
      return () => {
        cancelled = true;
      };
    }
    setState((prev) => (prev === 'ready' ? 'ready' : 'loading'));
    void resolveWithCache(permalink, onResolveTrack).then((track) => {
      if (cancelled) return;
      if (track) {
        setResolved(track);
        setState('ready');
      } else {
        setState((prev) => (prev === 'ready' ? 'ready' : 'failed'));
      }
    });
    return () => {
      cancelled = true;
    };
    // onResolveTrack стабилен в приложении; смена ссылки — новая карточка через key у родителя при необходимости
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permalink]);

  const track: ScTrack | null = useMemo(() => {
    if (resolved) return resolved;
    if (attachment.trackId != null) {
      return {
        id: attachment.trackId,
        title: attachment.title || '',
        artwork_url: attachment.artworkUrl ?? null,
        duration: attachment.durationMs ?? undefined,
        permalink_url: permalink || '',
        user: { id: 0, username: attachment.artist || 'SoundCloud' },
      } as unknown as ScTrack;
    }
    return null;
  }, [resolved, attachment, permalink]);

  const title = resolved?.title || attachment.title || '';
  const artist = resolved?.user?.username || attachment.artist || '';
  const artworkUrl = getHighResArtwork(resolved?.artwork_url ?? attachment.artworkUrl ?? null, 300);
  const durationMs = resolved?.duration ?? attachment.durationMs ?? 0;

  // «Шеринг» справа (блок E): копируем ссылку на трек; на короткое время показываем галочку.
  const [copied, setCopied] = useState(false);
  const shareUrl = permalink || track?.permalink_url || '';
  const handleShare = async () => {
    if (!shareUrl || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard недоступен — тихо игнорируем, кнопка остаётся рабочей при следующем клике
    }
  };

  if (state === 'failed') {
    if (!permalink || !isSafeExternalUrl(permalink) || !isTrustedSoundCloudUrl(permalink)) {
      return null;
    }
    return (
      <button
        type="button"
        onClick={() => window.open(permalink, '_blank', 'noopener,noreferrer')}
        className="mt-1 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] text-zinc-300 hover:text-white hover:bg-black/45 transition cursor-pointer"
      >
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{permalink.replace(/^https:\/\//, '')}</span>
      </button>
    );
  }

  if (state === 'loading') {
    return (
      <div
        aria-hidden="true"
        className="mt-1 flex w-[260px] max-w-full items-center gap-2.5 rounded-2xl border border-white/10 bg-black/25 p-2"
      >
        <div className="h-14 w-14 shrink-0 animate-pulse rounded-xl bg-white/[0.07]" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="h-3 w-3/4 animate-pulse rounded bg-white/[0.08]" />
          <div className="h-2.5 w-1/2 animate-pulse rounded bg-white/[0.06]" />
          <div className="h-2.5 w-1/3 animate-pulse rounded bg-white/[0.05]" />
        </div>
        <Loader2 className="w-4 h-4 shrink-0 animate-spin text-zinc-500" />
      </div>
    );
  }

  return (
    <div className="mt-1 flex w-[280px] max-w-full min-w-0 items-stretch gap-2.5 rounded-2xl border border-white/10 bg-black/25 p-2">
      {/* Обложка — кнопка Play (блок E): круг на тёмной подложке читается на любой обложке */}
      <button
        type="button"
        aria-label={t('library.playTrack')}
        disabled={!track}
        onClick={() => track && onPlayTrack(track)}
        className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-800 border border-white/[0.08] cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wc-accent)]"
      >
        <ArtworkImage
          src={artworkUrl || null}
          alt=""
          fallbackText={title || artist || 'SC'}
          className="h-full w-full"
        />
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/55 ring-1 ring-white/50 shadow-md">
            <Play className="h-3.5 w-3.5 fill-white text-white ml-0.5" />
          </span>
        </span>
      </button>
      <div className="min-w-0 flex-1 self-center">
        <Tooltip label={title} className="w-full min-w-0">
          <TrackLink
            track={track}
            onOpenTrack={onOpenTrack}
            dataTrackTitle
            className="block truncate text-xs font-semibold text-white hover:text-white max-w-full"
          >
            {title}
          </TrackLink>
        </Tooltip>
        <Tooltip label={artist} className="w-full min-w-0">
          <UserLink
            userId={track?.user?.id}
            onOpen={onOpenUser}
            className="block truncate text-[11px] text-zinc-400 hover:text-white max-w-full"
          >
            {artist}
          </UserLink>
        </Tooltip>
        {durationMs > 0 && (
          <p className="text-[10px] tabular-nums text-zinc-500">{formatDuration(durationMs)}</p>
        )}
      </div>
      {/* Справа — только шеринг (блок E): play живёт на обложке, дублей нет */}
      <div className="flex shrink-0 items-center">
        <Tooltip label={t('library.copyLinkShort')}>
          <button
            type="button"
            aria-label={t('library.copyLinkShort')}
            disabled={!shareUrl}
            onClick={() => void handleShare()}
            className={`flex h-8 w-8 items-center justify-center rounded-full border transition cursor-pointer disabled:opacity-40 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--wc-accent)] ${
              copied
                ? 'wc-accent-soft-bg wc-accent-border text-emerald-300'
                : 'wc-accent-soft-bg wc-accent-border wc-accent-light hover:brightness-110'
            }`}
          >
            {copied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
          </button>
        </Tooltip>
      </div>
    </div>
  );
};
