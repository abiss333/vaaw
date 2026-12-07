import { Play } from 'lucide-react';
import type { ScTrack } from '../../shared/types';

interface FeedControlsProps {
  tracks: ScTrack[];
  onPlay: (track: ScTrack, tracks: ScTrack[], shuffle: boolean) => void;
}

export function FeedControls({ tracks, onPlay }: FeedControlsProps) {
  return <div className="feed-controls">
    <button type="button" disabled={!tracks.length} onClick={() => { if (tracks[0]) onPlay(tracks[0], tracks, false); }}><Play size={15} fill="currentColor" /> Слушать всё</button>
    <button type="button" disabled={!tracks.length} onClick={() => { const track = tracks[Math.floor(Math.random() * tracks.length)]; if (track) onPlay(track, tracks, true); }}>Перемешать</button>
  </div>;
}
