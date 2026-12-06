// Unit 13 (transport). Rewind, play/pause, stop, position, undo/redo, zoom and master volume.
// Built on the library's hooks, not its styled buttons, so the bar looks like the rest of the app.
import { useEffect, useRef } from "react";
import {
  useCurrentTime,
  useEditorControls,
  useIsPlaying,
  usePlaybackControls,
  usePlaybackRefs,
  useTimeFormat,
  useUndoRedo,
  useZoom,
} from "@waveform-playlist/browser";
import { Pause, Play, Redo2, SkipBack, Square, Undo2, Volume2, VolumeX, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useDaw } from "../context";
import { MASTER_MAX, clampVolume, formatVolume, shortcutTitles } from "./transportFormat";

const FRAME_ID = "daw-transport-position";

/** The cursor time. It follows playback through the provider's frame loop and never re-renders on it. */
function PositionReadout() {
  const { currentTime } = useCurrentTime();
  const { formatTime } = useTimeFormat();
  const { registerFrameCallback, unregisterFrameCallback } = usePlaybackRefs();
  const ref = useRef<HTMLSpanElement>(null);
  const format = useRef(formatTime);
  format.current = formatTime;

  // At rest (a seek, pause or stop) the context value is the truth.
  useEffect(() => {
    if (ref.current) ref.current.textContent = formatTime(currentTime);
  }, [currentTime, formatTime]);

  // While playing, the frame loop drives it.
  useEffect(() => {
    registerFrameCallback(FRAME_ID, ({ visualTime }) => {
      if (ref.current) ref.current.textContent = format.current(visualTime);
    });
    return () => unregisterFrameCallback(FRAME_ID);
  }, [registerFrameCallback, unregisterFrameCallback]);

  return (
    <span
      ref={ref}
      role="timer"
      aria-label="Position"
      className="min-w-[6.5rem] rounded-md border bg-muted px-2 py-1 text-center font-mono text-sm tabular-nums"
    />
  );
}

export function Transport() {
  const { arrangement, master, markDirty } = useDaw();
  const { play, pause, stop, seekTo } = usePlaybackControls();
  const { isPlaying } = useIsPlaying();
  const { zoomIn, zoomOut } = useEditorControls();
  const { canZoomIn, canZoomOut } = useZoom();
  const { canUndo, canRedo } = useUndoRedo();
  const titles = shortcutTitles(typeof navigator === "undefined" ? "" : navigator.platform);
  const volume = clampVolume(master.volume);

  const btn = "h-9 w-9";
  return (
    <div role="toolbar" aria-label="Transport" className="flex flex-wrap items-center gap-1">
      <Button variant="ghost" size="icon" className={btn} title={titles.rewind} aria-label="Rewind" onClick={() => seekTo(0)}>
        <SkipBack className="h-4 w-4" />
      </Button>
      <Button
        variant="secondary"
        size="icon"
        className={btn}
        title={isPlaying ? titles.pause : titles.play}
        aria-label={isPlaying ? "Pause" : "Play"}
        aria-pressed={isPlaying}
        onClick={() => (isPlaying ? pause() : void play())}
      >
        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </Button>
      <Button variant="ghost" size="icon" className={btn} title={titles.stop} aria-label="Stop" onClick={() => stop()}>
        <Square className="h-4 w-4" />
      </Button>

      <PositionReadout />

      <div className="mx-1 h-6 w-px bg-border" aria-hidden />

      <Button
        variant="ghost"
        size="icon"
        className={btn}
        title={titles.undo}
        aria-label="Undo"
        disabled={!canUndo}
        onClick={() => arrangement.undo()}
      >
        <Undo2 className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className={btn}
        title={titles.redo}
        aria-label="Redo"
        disabled={!canRedo}
        onClick={() => arrangement.redo()}
      >
        <Redo2 className="h-4 w-4" />
      </Button>

      <div className="mx-1 h-6 w-px bg-border" aria-hidden />

      <Button
        variant="ghost"
        size="icon"
        className={btn}
        title={titles.zoomOut}
        aria-label="Zoom out"
        disabled={!canZoomOut}
        onClick={() => zoomOut()}
      >
        <ZoomOut className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className={btn}
        title={titles.zoomIn}
        aria-label="Zoom in"
        disabled={!canZoomIn}
        onClick={() => zoomIn()}
      >
        <ZoomIn className="h-4 w-4" />
      </Button>

      <div className="mx-1 h-6 w-px bg-border" aria-hidden />

      <div className="flex items-center gap-2" title="Master volume">
        {volume === 0 ? (
          <VolumeX className="h-4 w-4 text-muted-foreground" aria-hidden />
        ) : (
          <Volume2 className="h-4 w-4 text-muted-foreground" aria-hidden />
        )}
        <Slider
          aria-label="Master volume"
          className="my-0 w-28"
          min={0}
          max={MASTER_MAX}
          step={0.01}
          value={[volume]}
          onValueChange={([v]) => master.setVolume(clampVolume(v))}
          onValueCommit={() => markDirty()}
        />
        <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{formatVolume(volume)}</span>
      </div>
    </div>
  );
}
