import React from 'react';
import type { ScTrack } from '../../shared/types';
import { QueueStudio } from './QueueStudio';

export interface QueueDrawerProps {
  open: boolean; queue: ScTrack[]; currentIndex: number; accentColor: string; isPlaying: boolean;
  likedSet: Set<number>; repostedSet: Set<number>;
  onSelectIndex: (idx: number) => void; onTogglePlay: () => void;
  onRemoveIndex: (idx: number) => void; onMove: (from: number, to: number) => void; onPlayNext: (idx: number) => void;
  onClearUpcoming: () => void; onClose: () => void;
  onLike: (track: ScTrack) => void; onRepost: (track: ScTrack) => void; onDislike: (track: ScTrack) => void;
  onPlaylist: (track: ScTrack) => void; onArtist: (id: number) => void; onLyrics: (track: ScTrack) => void;
  /** Открыть страницу трека по клику на название в очереди (этап 6). */
  onOpenTrack?: (track: ScTrack) => void;
  /** CTA в пустом состоянии очереди. */
  onStartWave?: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = (props) => <QueueStudio {...props} />;
