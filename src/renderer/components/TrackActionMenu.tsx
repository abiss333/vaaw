import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { computeAnchoredPosition } from '../utils/viewportAnchor';
import { createPortal } from 'react-dom';
import type { ScTrack } from '../../shared/types';
import { openTrackComments } from './CommentsModal';
import { t } from '../../i18n';
import { OverflowTooltip } from './Tooltip';

export interface TrackActionMenuProps {
  track: ScTrack;
  x: number;
  y: number;
  liked: boolean;
  reposted?: boolean;
  playing?: boolean;
  onClose: () => void;
  onPlay: () => void;
  onLike: () => void;
  onRepost?: () => void;
  onNext?: () => void;
  onQueue?: () => void;
  onDislike?: () => void;
  onPlaylist?: () => void;
  onRemovePlaylist?: () => void;
  onRemoveQueue?: () => void;
  onArtist?: () => void;
  onLyrics?: () => void;
  /** Редактировать трек (показывается только для своих треков). */
  onEdit?: () => void;
  onSendToMessage?: () => void;
}

export function TrackActionMenu(props: TrackActionMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [copyError, setCopyError] = useState('');
  // Единый viewport-anchor механизм (блок F): меню у курсора, целиком в окне на любом разрешении.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const pos = computeAnchoredPosition(
      { top: props.y, left: props.x, width: 0, height: 0 },
      { width: node.offsetWidth || 246, height: node.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      { preferred: 'below', align: 'start', offset: 0, margin: 8 }
    );
    node.style.left = `${pos.left}px`;
    node.style.top = `${pos.top}px`;
  }, [props.x, props.y]);
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const closeOutside = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) props.onClose(); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); props.onClose(); } };
    // Не закрываем меню по scroll: событие прилетает из любого контейнера (capture), в т.ч. от
    // re-measure виртуального списка — меню само позиционируется в пределах окна (см. useLayoutEffect).
    document.addEventListener('mousedown', closeOutside); window.addEventListener('keydown', key, true);
    window.addEventListener('resize', props.onClose);
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => { document.removeEventListener('mousedown', closeOutside); window.removeEventListener('keydown', key, true); window.removeEventListener('resize', props.onClose); if (previousFocus?.isConnected) previousFocus.focus(); };
    // Регистрируем слушатели один раз при монтировании: родитель каждый рендер передаёт
    // новый inline-onClose, и перепривязка каждый тик плеера (~250 мс) воровала фокус обратно
    // на кнопку-триггер и могла закрыть меню через побочный скролл.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const action = (label: string, fn?: () => void, danger = false) => fn && <button type="button" onClick={() => { props.onClose(); fn(); }} className={`w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)] ${danger ? 'text-rose-300' : 'text-zinc-200'}`}>{label}</button>;
  return createPortal(<div ref={ref} role="group" aria-label={t('library.trackActionsAria', { title: props.track.title })} onContextMenu={e => e.preventDefault()} style={{ left: Math.max(8, Math.min(props.x, window.innerWidth - 258)), top: Math.max(8, Math.min(props.y, window.innerHeight - 450)) }} className="wc-anim-menu glass-strong fixed z-[300] w-[246px] max-h-[calc(100vh-24px)] overflow-y-auto rounded-2xl shadow-2xl p-1.5">
    <div className="px-3 py-2 border-b border-white/10 mb-1"><OverflowTooltip label={props.track.title} className="w-full min-w-0"><p className="text-xs font-semibold text-white truncate">{props.track.title}</p></OverflowTooltip><OverflowTooltip label={props.track.user?.username} className="w-full min-w-0"><p className="text-xs text-zinc-400 truncate">{props.track.user?.username}</p></OverflowTooltip></div>
    {action(props.playing ? t('library.wavePause') : t('library.playTrack'), props.onPlay)}
    {action(t('library.playNext'), props.onNext)}
    {action(t('library.addToQueueEnd'), props.onQueue)}
    {action(props.liked ? t('player.unlikeShort') : t('main.queueLikeTrack'), props.onLike)}
    {action(props.reposted ? t('library.unrepostTrack') : t('library.repostTrack'), props.onRepost)}
    {action(t('library.waveDislike'), props.onDislike)}
    {action(t('library.addToPlaylist'), props.onPlaylist)}
    {action(t('library.removeFromPlaylist'), props.onRemovePlaylist, true)}
    {action(t('main.queueRemoveTitle'), props.onRemoveQueue, true)}
    {action(t('library.openArtist'), props.onArtist)}
    {action(t('library.comments'), () => openTrackComments([props.track]))}
    {action(t('player.lyricsTooltipTitle'), props.onLyrics)}
    {action(t('library.editTrack'), props.onEdit)}
    {action(t('main.messagesSendTrack'), props.onSendToMessage)}
    {props.track.permalink_url && <><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(props.track.permalink_url); props.onClose(); } catch { setCopyError(t('library.copyLinkFailed')); } }} className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-[color-mix(in_srgb,var(--wc-accent)_20%,transparent)]">{t('library.copyLinkShort')}</button>{action(t('library.openOnSoundCloud'), () => window.open(props.track.permalink_url, '_blank'))}</>}
    {copyError && <p role="alert" className="px-3 text-xs text-rose-300">{copyError}</p>}
  </div>, document.body);
}
