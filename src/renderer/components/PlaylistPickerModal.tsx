import React, { useState } from 'react';
import { Check, FolderPlus, Globe, ListMusic, Lock, Plus, X } from 'lucide-react';
import type { ScPlaylist, ScTrack } from '../../shared/types';
import { getHighResArtwork } from '../utils/format';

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
    <div className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="app-dialog w-full max-w-md rounded-2xl border border-white/10 bg-[#101018] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl wc-accent-soft-bg border wc-accent-border flex items-center justify-center shrink-0">
              <FolderPlus className="w-4 h-4 wc-accent-light" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                {track ? 'Добавить в плейлист' : 'Новый плейлист'}
              </h2>
              {track && <p className="text-[11px] text-zinc-400 truncate">{track.title}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {track && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Ваши плейлисты на SoundCloud
              </div>
              {ownPlaylists.length === 0 ? (
                <p className="text-xs text-zinc-500 py-2">
                  У вас пока нет собственных плейлистов — создайте первый ниже.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {ownPlaylists.map((pl) => {
                    const hasTrack = Boolean(pl.tracks?.some((t) => t.id === track.id));
                    const art = getHighResArtwork(pl.artwork_url, pl.user?.avatar_url);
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
                            : 'bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.07] text-zinc-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {art ? (
                            <img src={art} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
                              <ListMusic className="w-4 h-4 text-zinc-500" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium truncate">{pl.title}</div>
                            <div className="text-[11px] text-zinc-400">
                              {pl.track_count} треков
                            </div>
                          </div>
                        </div>

                        <div
                          className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                            hasTrack
                              ? 'wc-accent-bg text-white'
                              : 'bg-white/[0.06] text-zinc-400'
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

          {/* Create new playlist */}
          <form
            onSubmit={handleCreate}
            className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.07] space-y-3"
          >
            <div className="text-xs font-semibold text-white">
              {track ? 'Создать новый плейлист и добавить трек' : 'Название нового плейлиста'}
            </div>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Например: Ночная подборка"
              className="w-full h-9 px-3 rounded-xl bg-black/45 border border-white/10 text-xs text-white placeholder:text-zinc-600 wc-accent-focus outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/40 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setIsPublic(true)}
                  className={`px-2.5 py-1 rounded-md text-[11px] flex items-center gap-1 cursor-pointer ${
                    isPublic ? 'bg-white/[0.12] text-white' : 'text-zinc-400'
                  }`}
                >
                  <Globe className="w-3 h-3" /> Публичный
                </button>
                <button
                  type="button"
                  onClick={() => setIsPublic(false)}
                  className={`px-2.5 py-1 rounded-md text-[11px] flex items-center gap-1 cursor-pointer ${
                    !isPublic ? 'bg-white/[0.12] text-white' : 'text-zinc-400'
                  }`}
                >
                  <Lock className="w-3 h-3" /> Приватный
                </button>
              </div>

              <button
                type="submit"
                disabled={creating || !newTitle.trim()}
                className="h-8 px-4 rounded-xl wc-accent-btn hover:brightness-110 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
              >
                {creating ? 'Создание…' : 'Создать'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
