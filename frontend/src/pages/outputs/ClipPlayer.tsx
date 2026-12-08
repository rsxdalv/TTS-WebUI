import { Play } from "lucide-react";
import React from "react";

import { AudioPlayer } from "../../components/MemoizedWaveSurferPlayer";
import { cn } from "../../lib/utils";
import { clock } from "./generationView";

/**
 * The player of a history card. A light row (play, length) until Play is
 * pressed, then the compact timeline player. The length is read when the card
 * shows (metadata only); a page of cards must not fetch and decode every clip.
 *
 * One clip at a time is the timeline player's own rule. No download button
 * here: the card has one.
 */
export const ClipPlayer = ({ src, className }: { src: string; className?: string }) => {
  const [started, setStarted] = React.useState(false);
  const [duration, setDuration] = React.useState(0);
  const [failed, setFailed] = React.useState(false);

  if (started) {
    // Full volume: the compact player has no slider to turn it up with.
    return <AudioPlayer url={src} compact autoplay volume={1} className={className} />;
  }

  return (
    <div className={cn("flex min-h-8 items-center gap-2 text-gray-500 dark:text-gray-400", className)}>
      <button
        type="button"
        onClick={() => setStarted(true)}
        aria-label="Play"
        className="shrink-0 rounded-sm p-1 hover:text-[rgb(52_128_163)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Play className="h-5 w-5 fill-current" />
      </button>
      {failed ? (
        <span className="min-w-0 flex-1 text-xs text-destructive">The clip could not be loaded.</span>
      ) : (
        <>
          <span className="h-px min-w-0 flex-1 bg-border" aria-hidden />
          <span className="shrink-0 text-[10px] tabular-nums">0:00 / {clock(duration)}</span>
        </>
      )}
      <audio
        src={src}
        preload="metadata"
        // A stream without a length reports Infinity or NaN; clock() shows 0:00 then.
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onError={() => setFailed(true)}
      />
    </div>
  );
};
