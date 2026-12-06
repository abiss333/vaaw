import type { ScTrack } from '../../shared/types';
import { buildFingerprintString } from '../../shared/wave';
/** Check again at delivery time so in-flight recommendations cannot undo a dislike. */
export function allowedInWave(track: ScTrack, blocked: { ids: number[]; fps: string[] }): boolean {
  return !blocked.ids.includes(track.id) && !blocked.fps.includes(buildFingerprintString(track));
}
