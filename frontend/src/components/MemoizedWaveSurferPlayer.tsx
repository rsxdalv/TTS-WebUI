import React, { useRef, useState } from "react";
import { cn } from "../lib/utils";
import { DownloadButton } from "./DownloadButton";
import { getLocalFilePlaybackURL } from "./FileInput";
import { clock, useWavesurfer } from "./useWavesurfer";

export { claimPlayback, releasePlayback } from "./useWavesurfer";

export type AudioPlayerProps = {
  url?: string;
  /** One 32px row: play, waveform with a thin timeline, time. */
  compact?: boolean;
  autoplay?: boolean;
  loop?: boolean;
  /** Default: shown on the full player, hidden on the compact one. */
  showDownload?: boolean;
  /** Without an audio extension, the clip's own one is added. */
  downloadName?: string;
  volume?: number;
  className?: string;
  onPlay?: () => void;
  onPause?: () => void;
  onError?: (error: unknown) => void;
};

// The timeline plugin fades every minor label to 25% (inline, inside its shadow
// root), which cannot be read on a dark card.
const waveLabel =
  "[--wave-label:#2D5B88] dark:[--wave-label:#9cc3e6] dark:[&_*::part(timeline-notch)]:opacity-60!";
const buttonClass =
  "p-1 rounded-sm hover:text-[rgb(52_128_163)] disabled:opacity-40";
const failedText = "The clip could not be loaded.";
// The theme's destructive red is too dim to read as text on a dark card.
const failedClass = "text-xs text-destructive dark:text-red-400";

const Icon = ({ d, className }: { d: string; className: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path fillRule="evenodd" clipRule="evenodd" d={d} />
  </svg>
);

const icons = {
  play: "M4.5 5.653c0-1.427 1.529-2.33 2.779-1.643l11.54 6.347c1.295.712 1.295 2.573 0 3.286L7.28 19.99c-1.25.687-2.779-.217-2.779-1.643V5.653Z",
  pause:
    "M6.75 5.25a.75.75 0 0 1 .75-.75H9a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H7.5a.75.75 0 0 1-.75-.75V5.25Zm7.5 0A.75.75 0 0 1 15 4.5h1.5a.75.75 0 0 1 .75.75v13.5a.75.75 0 0 1-.75.75H15a.75.75 0 0 1-.75-.75V5.25Z",
  back: "M9.195 18.44c1.25.714 2.805-.189 2.805-1.629v-2.34l6.945 3.968c1.25.715 2.805-.188 2.805-1.628V8.69c0-1.44-1.555-2.343-2.805-1.628L12 11.029v-2.34c0-1.44-1.555-2.343-2.805-1.628l-7.108 4.061c-1.26.72-1.26 2.536 0 3.256l7.108 4.061Z",
  forward:
    "M5.055 7.06C3.805 6.347 2.25 7.25 2.25 8.69v8.122c0 1.44 1.555 2.343 2.805 1.628L12 14.471v2.34c0 1.44 1.555 2.343 2.805 1.628l7.108-4.061c1.26-.72 1.26-2.536 0-3.256l-7.108-4.061C13.555 6.346 12 7.249 12 8.689v2.34L5.055 7.061Z",
  volume:
    "M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.508c-1.141 0-2.318.664-2.66 1.905A9.76 9.76 0 001.5 12c0 .898.121 1.768.35 2.595.341 1.24 1.518 1.905 2.659 1.905h1.93l4.5 4.5c.945.945 2.561.276 2.561-1.06V4.06zM18.584 5.106a.75.75 0 011.06 0c3.808 3.807 3.808 9.98 0 13.788a.75.75 0 11-1.06-1.06 8.25 8.25 0 000-11.668.75.75 0 010-1.06zM15.932 7.757a.75.75 0 011.061 0 6 6 0 010 8.486.75.75 0 01-1.06-1.061 4.5 4.5 0 000-6.364.75.75 0 010-1.06z",
};

/**
 * The app's audio player: waveform, timeline and controls, with no label and no
 * "Send to..." (AudioOutput adds those). Only one plays at a time.
 */
export const AudioPlayer = React.memo(function AudioPlayer({
  url,
  compact = false,
  autoplay = false,
  loop = false,
  showDownload = !compact,
  downloadName,
  // The compact row has no volume slider, so it plays the clip as it is.
  volume: initialVolume = compact ? 1 : 0.4,
  className,
  onPlay,
  onPause,
  onError,
}: AudioPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [volume, setVolume] = useState(initialVolume);
  const playbackUrl = getLocalFilePlaybackURL(url);
  const { wavesurfer, isPlaying, time, duration, failed } = useWavesurfer(
    containerRef,
    playbackUrl,
    { compact, autoplay, loop, volume, onPlay, onPause, onError }
  );

  const disabled = !wavesurfer || failed;
  const toggle = () => {
    wavesurfer?.playPause().catch(() => {});
  };
  const skip = (share: number) => {
    const length = wavesurfer?.getDuration();
    if (!wavesurfer || !length) return;
    const at = wavesurfer.getCurrentTime() / length + share;
    wavesurfer.seekTo(Math.min(1, Math.max(0, at)));
  };

  const playButton = (size: string) => (
    <button
      type="button"
      onClick={toggle}
      disabled={disabled}
      aria-label={isPlaying ? "Pause" : "Play"}
      className={cn(buttonClass, "shrink-0")}
    >
      <Icon
        d={isPlaying ? icons.pause : icons.play}
        className={cn(size, isPlaying && "text-[rgb(52_128_163)]")}
      />
    </button>
  );
  const readout = (
    <span className="shrink-0 whitespace-nowrap tabular-nums">
      {clock(time)} / {clock(duration)}
    </span>
  );
  const download = showDownload && (
    <DownloadButton url={playbackUrl} name={downloadName} />
  );

  if (compact) {
    return (
      <div
        className={cn(
          "w-full flex items-center gap-2 text-gray-500 dark:text-gray-400",
          className
        )}
      >
        {playButton("w-5 h-5")}
        <div
          ref={containerRef}
          className={cn("min-w-0 flex-1", waveLabel, failed && "hidden")}
          style={{ minHeight: 32 }}
        />
        {failed ? (
          <span role="alert" className={cn("min-w-0 flex-1", failedClass)}>
            {failedText}
          </span>
        ) : (
          <span className="shrink-0 text-[10px]">{readout}</span>
        )}
        {download}
      </div>
    );
  }

  return (
    <div className={cn("w-full", className)}>
      <div
        ref={containerRef}
        className={cn(waveLabel, failed && "hidden")}
        style={{ minHeight: 80 }}
      />
      {failed && (
        <p role="alert" className={failedClass}>
          {failedText}
        </p>
      )}

      {/* Wraps in a narrow box instead of drawing the groups over each other. */}
      <div className="w-full flex flex-wrap items-center justify-center gap-x-1 gap-y-1 mt-2 text-gray-500 dark:text-gray-400">
        <div className="flex items-center gap-1 flex-1">
          <Icon d={icons.volume} className="w-5 h-5" />
          <input
            type="range"
            aria-label="Volume"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            className="w-16 h-1 bg-gray-300 dark:bg-gray-600 rounded-lg appearance-none cursor-pointer"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => skip(-0.1)}
            disabled={disabled}
            aria-label="Back 10%"
            className={buttonClass}
          >
            <Icon d={icons.back} className="w-6 h-6" />
          </button>
          {playButton("w-8 h-8")}
          <button
            type="button"
            onClick={() => skip(0.1)}
            disabled={disabled}
            aria-label="Forward 10%"
            className={buttonClass}
          >
            <Icon d={icons.forward} className="w-6 h-6" />
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 justify-end text-xs">
          {readout}
          {download}
        </div>
      </div>
    </div>
  );
});
