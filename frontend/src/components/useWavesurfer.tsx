import { RefObject, useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import Timeline from "wavesurfer.js/dist/plugins/timeline.js";
import { formatTime } from "./audio/audioUtils";

/** Whatever can be paused: a wavesurfer instance or an <audio> element. */
type Pausable = { pause: () => void };

let current: Pausable | null = null;

/** Call when `player` starts: the one that was playing is paused. */
export const claimPlayback = (player: Pausable) => {
  if (current && current !== player) current.pause();
  current = player;
};

/** Call when `player` goes away. */
export const releasePlayback = (player: Pausable) => {
  if (current === player) current = null;
};

export const clock = formatTime;

const look = {
  cursorWidth: 2,
  cursorColor: "rgb(52, 128, 163)",
  waveColor: "rgb(129, 144, 150)",
  progressColor: "rgb(78, 158, 196)",
  normalize: true,
  dragToSeek: true,
  barWidth: 2,
  barRadius: 10,
};

const sizes = {
  full: { height: 50, minPxPerSec: 20, sampleRate: 44100, barGap: 3 },
  compact: { height: 22, sampleRate: 8000, barGap: 2 },
};

// --wave-label is set by the player's container, so it follows the theme.
const labelStyle = { fontSize: "10px", color: "var(--wave-label)" };

// A plugin instance belongs to one wavesurfer: make new ones every time.
const timelines = (compact: boolean) =>
  compact
    ? [
        Timeline.create({
          height: 10,
          formatTimeCallback: clock,
          style: { ...labelStyle, fontSize: "8px" },
        }),
      ]
    : [
        Timeline.create({
          height: 15,
          insertPosition: "beforebegin",
          timeInterval: 0.2,
          primaryLabelInterval: 0,
          secondaryLabelInterval: 1,
          formatTimeCallback: () => "",
          style: labelStyle,
        }),
        Timeline.create({
          height: 15,
          timeInterval: 0.5,
          primaryLabelInterval: 60,
          secondaryLabelInterval: 1,
          formatTimeCallback: clock,
          style: labelStyle,
        }),
      ];

export type WavesurferSettings = {
  compact: boolean;
  autoplay: boolean;
  loop: boolean;
  volume: number;
  rate: number;
  /** Report the exact time (subtitles need it), not whole seconds. */
  fineTime: boolean;
  onPlay?: () => void;
  onPause?: () => void;
  onError?: (error: unknown) => void;
};

/**
 * One wavesurfer per url (and size), built when the container comes near the
 * viewport. Callbacks and flags are read when they are needed, so a parent that
 * re-renders does not reload the clip.
 */
export const useWavesurfer = (
  containerRef: RefObject<HTMLDivElement | null>,
  url: string | undefined,
  settings: WavesurferSettings
) => {
  const { compact, autoplay, volume, rate } = settings;
  const latest = useRef(settings);
  useEffect(() => {
    latest.current = settings;
  });

  const [near, setNear] = useState(false);
  const [wavesurfer, setWavesurfer] = useState<WaveSurfer | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (near || !el) return;
    if (autoplay || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: "300px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [near, autoplay, containerRef]);

  useEffect(() => {
    const container = containerRef.current;
    if (!near || !url || !container) return;
    let gone = false;
    setIsPlaying(false);
    setTime(0);
    setDuration(0);
    setFailed(false);

    const player = WaveSurfer.create({
      ...look,
      ...(compact ? sizes.compact : sizes.full),
      plugins: timelines(compact),
      container,
    });
    player.setVolume(latest.current.volume);

    const subscriptions = [
      player.on("play", () => {
        claimPlayback(player);
        setIsPlaying(true);
        latest.current.onPlay?.();
      }),
      player.on("pause", () => {
        setIsPlaying(false);
        latest.current.onPause?.();
      }),
      // Whole seconds: the readout needs no more, and React skips equal values.
      player.on("timeupdate", (t) =>
        setTime(latest.current.fineTime ? t : Math.floor(t))
      ),
      player.on("finish", () => {
        setIsPlaying(false);
        if (latest.current.loop) player.play().catch(() => {});
      }),
      player.on("ready", (seconds) => {
        setDuration(seconds);
        player.setPlaybackRate(latest.current.rate);
        // Not wavesurfer's own autoplay: that also starts a clip whose player
        // was removed while it was still loading.
        if (latest.current.autoplay) player.play().catch(() => {});
      }),
    ];

    player
      .load(url)
      .catch((e) => {
        if (gone) return;
        console.error("Audio failed to load", url, e);
        setFailed(true);
        latest.current.onError?.(e);
      })
      .finally(() => {
        if (!gone) return;
        // The load went on after destroy and made an object URL nobody frees.
        const src = player.getMediaElement().src;
        if (src.startsWith("blob:") && src !== url) URL.revokeObjectURL(src);
      });
    setWavesurfer(player);

    return () => {
      gone = true;
      subscriptions.forEach((unsubscribe) => unsubscribe());
      releasePlayback(player);
      player.destroy();
      setWavesurfer(null);
    };
  }, [near, url, compact, containerRef]);

  useEffect(() => {
    wavesurfer?.setVolume(volume);
  }, [wavesurfer, volume]);
  useEffect(() => {
    wavesurfer?.setPlaybackRate(rate);
  }, [wavesurfer, rate]);

  return { wavesurfer, isPlaying, time, duration, failed };
};
