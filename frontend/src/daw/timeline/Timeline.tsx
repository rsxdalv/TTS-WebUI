// Unit 14 (timeline view). Composes the library's parts the way the spike did:
// the plain <Waveform/> has no clip headers (nothing to drag), so the parts are
// written out here.
import {
  KeyboardShortcuts,
  WaveformClipHeaders,
  WaveformFades,
  WaveformPlayhead,
  WaveformRoot,
  WaveformSelection,
  WaveformTimescale,
  WaveformTrackControls,
  WaveformTracks,
  WaveformViewOptions,
  useArrangementTracks,
} from "@waveform-playlist/browser";
import { useDaw } from "../context";
import { FadeHandles } from "../fades/FadeHandles";
import { TrackControls } from "../tracks/TrackControls";

/** Height in pixels of one channel of a track. */
export const WAVE_HEIGHT = 80;
/** Width in pixels of the controls column beside the tracks (library default 200). */
export const CONTROLS_WIDTH = 220;

/** True when there is nothing on the timeline yet, so the hint is shown. */
export function timelineIsEmpty(tracks: readonly unknown[]): boolean {
  return tracks.length === 0;
}

/**
 * Timescale, one TrackControls strip (unit 17) per track, the tracks with clip
 * headers, fade curves and fade handles (unit 16), the selection and the
 * playhead. Scrolling and click-to-seek are the library's. Shortcuts: Space,
 * Escape and 0 for playback, S to split at the playhead, Ctrl/Cmd+Z and
 * Ctrl/Cmd+Shift+Z for undo and redo.
 *
 * Must sit inside the library's WebAudioProvider and ClipInteractionProvider;
 * the theme is the provider's `theme` prop (useDawTheme, set by the page shell).
 */
export function Timeline() {
  const { arrangement } = useDaw();
  const tracks = useArrangementTracks(arrangement);
  const empty = timelineIsEmpty(tracks);

  return (
    <div className="relative w-full min-w-0 overflow-hidden rounded-md border border-border bg-card">
      <KeyboardShortcuts playback clipSplitting undo />
      {/* WaveformViewOptions must be above the root, not among its children. */}
      <WaveformViewOptions waveHeight={WAVE_HEIGHT}>
        <WaveformRoot>
          <WaveformTimescale />
          <WaveformTrackControls width={CONTROLS_WIDTH}>
            <TrackControls />
          </WaveformTrackControls>
          <WaveformTracks gainScaled>
            <WaveformClipHeaders />
            <WaveformFades />
            <FadeHandles />
          </WaveformTracks>
          <WaveformSelection />
          <WaveformPlayhead />
        </WaveformRoot>
      </WaveformViewOptions>
      {empty && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 top-8 flex items-center justify-center text-sm text-muted-foreground"
          data-testid="daw-timeline-empty"
        >
          Drop audio files here or use Import
        </div>
      )}
    </div>
  );
}
