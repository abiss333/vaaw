import React, { useState } from 'react';
import { Check, FolderPlus, Globe, ListMusic, Lock, Plus, X } from 'lucide-react';
import type { ScPlaylist, ScTrack } from '../../shared/types';
import { getHighResArtwork } from '../utils/format';
import { ArtworkImage } from './ArtworkImage';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { t } from '../../i18n';
import { OverflowTooltip } from './Tooltip';

interface PlaylistPickerModalProps {
  open: boolean;
  track: ScTrack | null; // null = create new playlist standalone
  myUserId?: number | null;
  playlists: ScPlaylist[];
  onClose: () => void;
  onAddTrack: (playlistId: number, trackId: number) => Promise<void>;
  onRemoveTrack: (playlistId: number, trackId: number) => Promise<void>;
  onCreatePlaylist: (title: string, isPublic: boolean, initialTrackId?: number) => Promise<void>;
}

export const PlaylistPickerModal: React.FC<PlaylistPickerModalProps> = ({
  open,
  track,
  myUserId,
  playlists,
  onClose,
  onAddTrack,
  onRemoveTrack,
  onCreatePlaylist,
}) => {
  // Esc закрывает выбор плейлиста
  useEscapeKey(onClose, open);
  const [newTitle, setNewTitle] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [busyId, setBusyId] = useState<string | number | null>(null);
  const [creating, setCreating] = useState(false);

  if (!open) return null;

  const ownPlaylists = playlists.filter((pl) => {
    if (!myUserId) return true;
    return !pl.user?.id || pl.user.id === myUserId;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      await onCreatePlaylist(newTitle.trim(), isPublic, track?.id);
      setNewTitle('');
      if (!track) onClose();
    } finally {
      setCreating(false);
    }
  };

  const handleTogglePlaylist = async (pl: ScPlaylist, hasTrack: boolean) => {
    if (!track) return;
    const numericId = Number(pl.id);
    if (!Number.isFinite(numericId)) return;
    setBusyId(pl.id);
    try {
      if (hasTrack) {
        await onRemoveTrack(numericId, track.id);
      } else {
        await onAddTrack(numericId, track.id);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="app-backdrop fixed inset-0 z-[200] bg-black/70 wc-glass flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="app-dialog w-full max-w-md flex flex-col max-h-[85vh]" role="dialog" aria-modal="true" aria-label={track ? t('main.playlistPickerAddTitle') : t('main.playlistPickerNewTitle')}>
        <div className="wc-dialog-header">
          <div className="wc-dialog-title">
            <span className="wc-dialog-icon"><FolderPlus className="w-4 h-4" /></span>
            <div className="min-w-0">
              <h2>{track ? t('main.playlistPickerAddTitle') : t('main.playlistPickerNewTitle')}</h2>
              {track && <p>{track.title}</p>}
            </div>
          </div>
          <button type="button" onClick={onClose} className="wc-dialog-close" aria-label={t('common.close')}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 p-5 space-y-4 overflow-y-auto">
          {track && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                {t('main.playlistPickerYours')}
              </div>
              {ownPlaylists.length === 0 ? (
                <p className="text-xs text-[color:var(--text-muted)] py-2">
                  {t('main.playlistPickerEmpty')}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {ownPlaylists.map((pl) => {
                    const hasTrack = Boolean(pl.tracks?.some((t) => t.id === track.id));
                    const art = getHighResArtwork(pl.artwork_url) || getHighResArtwork(pl.tracks?.find((t) => t.artwork_url)?.artwork_url);
                    const busy = busyId === pl.id;
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleTogglePlaylist(pl, hasTrack)}
                        className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          hasTrack
                            ? 'wc-accent-soft-bg wc-accent-border text-white'
                            : 'bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border-white/[0.06] hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)] text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {art ? (
                            <ArtworkImage src={art} alt="" fallbackText={pl.title} className="w-9 h-9 rounded-lg shrink-0" />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
                              <ListMusic className="w-4 h-4 text-[color:var(--text-muted)]" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <OverflowTooltip label={pl.title} className="w-full min-w-0"><div className="text-xs font-medium truncate">{pl.title}</div></OverflowTooltip>
                            <div className="text-[11px] text-zinc-400">
                              {pl.track_count} {t('profile.tracksWord')}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                            hasTrack
                              ? 'wc-accent-bg text-[color:var(--wc-on-accent,#ffffff)]'
                              : 'bg-[color-mix(in_srgb,var(--wc-accent)_12%,transparent)] text-zinc-400'
                          }`}
                        >
                          {hasTrack ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Create new playlist: футер зафиксирован снизу, не уезжает при прокрутке списка */}
        <div className="shrink-0 border-t border-white/[0.07] px-5 py-4">
          <form
            onSubmit={handleCreate}
            className="p-3.5 rounded-2xl bg-[color-mix(in_srgb,var(--wc-accent)_6%,transparent)] border border-white/[0.07] space-y-3"
          >
            <div className="text-xs font-semibold text-white">
              {track ? t('main.playlistPickerCreateAndAdd') : t('main.playlistPickerNewName')}
            </div>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t('main.playlistPickerCreatePlaceholder')}
              className="w-full h-9 px-3 rounded-xl bg-black/45 border border-white/10 text-xs text-white placeholder:text-[color:var(--text-muted)] wc-accent-focus outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/40 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setIsPublic(true)}
                  className={`px-2.5 py-1 rounded-md text-[11px] flex items-center gap-1 cursor-pointer ${
                    isPublic ? 'bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] text-white' : 'text-zinc-400'
                  }`}
                >
                  <Globe className="w-3 h-3" /> {t('main.playlistPickerPublic')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsPublic(false)}
                  className={`px-2.5 py-1 rounded-md text-[11px] flex items-center gap-1 cursor-pointer ${
                    !isPublic ? 'bg-[color-mix(in_srgb,var(--wc-accent)_24%,transparent)] text-white' : 'text-zinc-400'
                  }`}
                >
                  <Lock className="w-3 h-3" /> {t('main.playlistPickerPrivate')}
                </button>
              </div>

              <button
                type="submit"
                disabled={creating || !newTitle.trim()}
                className="wc-btn-primary h-8 px-4 text-xs rounded-xl"
              >
                {creating ? t('main.playlistPickerCreating') : t('main.playlistPickerCreate')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
