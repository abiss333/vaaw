import { describe, expect, it } from 'vitest';
import { startTrackDrag, readTrackDrop, allowTrackDrop, TRACK_DRAG_TYPE } from '../src/renderer/utils/trackDrag';
import type { ScTrack } from '../src/shared/types';
function event() {
  const values = new Map<string, string>();
  let prevented = false;
  return { dataTransfer: {
    effectAllowed: '', dropEffect: '', get types() { return [...values.keys()]; },
    setData: (type: string, value: string) => values.set(type, value),
    getData: (type: string) => values.get(type) || '',
  }, preventDefault() { prevented = true; }, get prevented() { return prevented; } };
}
const track = { id: 42, title: 'Track', user: { username: 'Artist' } } as ScTrack;
describe('track drag and drop', () => {
  it('copies the original track and consumes each drop only once', () => {
    const e = event();
    startTrackDrag(e as unknown as React.DragEvent, track);
    expect(e.dataTransfer.effectAllowed).toBe('copy');
    allowTrackDrop(e as unknown as React.DragEvent);
    expect(e.prevented).toBe(true);
    expect(readTrackDrop(e as unknown as React.DragEvent)).toBe(track);
    expect(readTrackDrop(e as unknown as React.DragEvent)).toBeNull();
  });
  it('ignores external plain text instead of trusting arbitrary JSON', () => {
    const e = event(); e.dataTransfer.setData('text/plain', '{"id":42}');
    allowTrackDrop(e as unknown as React.DragEvent);
    expect(e.prevented).toBe(false);
    expect(readTrackDrop(e as unknown as React.DragEvent)).toBeNull();
  });
  it('rejects a mismatched payload', () => {
    const e = event(); startTrackDrag(e as unknown as React.DragEvent, track);
    e.dataTransfer.setData(TRACK_DRAG_TYPE, '123');
    expect(readTrackDrop(e as unknown as React.DragEvent)).toBeNull();
  });
});
