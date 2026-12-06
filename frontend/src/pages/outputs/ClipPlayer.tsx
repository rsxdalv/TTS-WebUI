import { Pause, Play } from "lucide-react";
import React from "react";

import { cn } from "../../lib/utils";
import { clock } from "./generationView";

/** A stream without a length reports Infinity or NaN: no seek bar then. */
const finite = (n: number) => (Number.isFinite(n) ? n : 0);

/** The clip that is playing now, so starting another one stops it. */
let playing: HTMLAudioElement | null = null;

/**
 * A small player for a history card: play / pause, a seek bar and the time.
 * The length is read when the card shows (metadata only), the audio itself is
 * fetched when it is played.
 */
export const ClipPlayer = ({ src, className }: { src: string; className?: string }) => {
  const ref = React.useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(
    () => () => {
      // A card that goes away (another page, a delete) must not leave a clip playing.
      const el = ref.current;
      if (el && playing === el) playing = null;
    },
    []
  );

  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      if (playing && playing !== el) playing.pause();
      playing = el;
      el.play().catch(() => setFailed(true));
    } else {
      el.pause();
    }
  };

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <button
        type="button"
        onClick={toggle}
        aria-label={isPlaying ? "Pause" : "Play"}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-px" />}
      </button>
      {failed ? (
        <span className="text-xs text-destructive">The clip could not be played.</span>
      ) : (
        <>
          <input
            type="range"
            aria-label="Seek"
            min={0}
            max={duration || 0}
            step={0.01}
            value={Math.min(time, duration || 0)}
            disabled={!duration}
            onChange={(e) => {
              const el = ref.current;
              if (el) el.currentTime = Number(e.target.value);
              setTime(Number(e.target.value));
            }}
            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-default"
          />
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {clock(time)} / {clock(duration)}
          </span>
        </>
      )}
      <audio
        ref={ref}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(finite(e.currentTarget.duration))}
        onDurationChange={(e) => setDuration(finite(e.currentTarget.duration))}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setTime(0);
        }}
        onError={() => setFailed(true)}
      />
    </div>
  );
};
