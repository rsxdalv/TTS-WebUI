// The pure parts of the timeline, kept apart from Timeline.tsx so a test can load them without the
// library's styled-components.

/** Height in pixels of one channel of a track. */
export const WAVE_HEIGHT = 80;
/** Width in pixels of the controls column beside the tracks (library default 200). */
export const CONTROLS_WIDTH = 220;

/** True when there is nothing on the timeline yet, so the hint is shown. */
export function timelineIsEmpty(tracks: readonly unknown[]): boolean {
  return tracks.length === 0;
}
