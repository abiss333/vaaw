import type { ScTrack } from '../../shared/types';
export const TRACK_DRAG_TYPE = 'application/x-wavecloud-track';
let draggedTrack: ScTrack | null = null;
export function startTrackDrag(event: React.DragEvent, track: ScTrack): void {
  draggedTrack = track;
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData(TRACK_DRAG_TYPE, String(track.id));
  event.dataTransfer.setData('text/plain', `${track.user.username} — ${track.title}`);
}
export function readTrackDrop(event: React.DragEvent): ScTrack | null {
  event.preventDefault();
  const track = draggedTrack;
  draggedTrack = null;
  return track && event.dataTransfer.getData(TRACK_DRAG_TYPE) === String(track.id) ? track : null;
}
export function allowTrackDrop(event: React.DragEvent): void {
  if (event.dataTransfer.types.includes(TRACK_DRAG_TYPE)) {
    event.preventDefault(); event.dataTransfer.dropEffect = 'copy';
  }
}
