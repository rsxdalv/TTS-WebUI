import { CaptionsIcon, DownloadIcon, PauseIcon, PlayIcon, RepeatIcon, RotateCcwIcon, ScissorsIcon, SkipBackIcon, SkipForwardIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import React from "react";
import WaveSurfer from "wavesurfer.js";
import RegionsPlugin, { type Region } from "wavesurfer.js/dist/plugins/regions.js";
import Timeline from "wavesurfer.js/dist/plugins/timeline.js";

import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { cueAt, decodePcm, downloadName, formatTime, nextRate, parseSubtitles, skipSeconds, slicePcm, stampedName, wavFile } from "./audioUtils";

export type EnhancedAudioPlayerProps = {
  url: string;
  /** The file's own name: used for downloads and trims. */
  name?: string;
  autoplay?: boolean;
  /** Where the loop button starts. */
  loop?: boolean;
  volume?: number;
  /** One skip, as a percentage of the clip. */
  skipPercent?: number;
  /** SRT / VTT / JSON text, or a list of `{ text, timestamp: [start, end] }`. */
  subtitles?: string | unknown[];
  /** Subtitles to fetch, when they are a file. */
  subtitlesUrl?: string;
  showDownload?: boolean;
  /** Given, the player can trim: it is called with the selected part as a WAV. */
  onTrim?: (file: File) => void | Promise<void>;
  /** Given, a button brings back the clip as it was before trimming. */
  onReset?: () => void | Promise<void>;
  className?: string;
};

const RULER = { fontSize: "10px", color: "#2D5B88" };

const Tool = ({ title, active, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active}
    className={cn(
      "flex h-8 min-w-8 items-center justify-center rounded-sm px-1 text-xs tabular-nums hover:text-[rgb(52_128_163)] disabled:opacity-40",
      active ? "text-[rgb(52_128_163)]" : "text-muted-foreground"
    )}
    {...props}
  >
    {children}
  </button>
);

/**
 * The waveform player with what Gradio's has: time and length, skip, speed, loop, volume, arrow keys,
 * subtitles, a download under the file's own name, and trimming.
 */
export const EnhancedAudioPlayer = ({
  url,
  name,
  autoplay = false,
  loop = false,
  volume: startVolume = 0.4,
  skipPercent = 5,
  subtitles,
  subtitlesUrl,
  showDownload = true,
  onTrim,
  onReset,
  className,
}: EnhancedAudioPlayerProps) => {
  const box = React.useRef<HTMLDivElement>(null);
  const surfer = React.useRef<WaveSurfer | null>(null);
  const regions = React.useRef<RegionsPlugin | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [volume, setVolume] = React.useState(startVolume);
  const [rate, setRate] = React.useState(1);
  const [looping, setLooping] = React.useState(loop);
  const [selection, setSelection] = React.useState<{ start: number; end: number } | null>(null);
  const [captions, setCaptions] = React.useState(true);
  const [fetched, setFetched] = React.useState("");
  const [problem, setProblem] = React.useState("");

  // Read by wavesurfer's callbacks, which are set up once per clip.
  const live = React.useRef({ looping, volume, rate, autoplay });
  live.current = { looping, volume, rate, autoplay };

  React.useEffect(() => setLooping(loop), [loop]);

  React.useEffect(() => {
    if (!box.current) return;
    const trim = RegionsPlugin.create();
    const ws = WaveSurfer.create({
      container: box.current,
      height: 50,
      cursorWidth: 2,
      cursorColor: "rgb(52, 128, 163)",
      waveColor: "rgb(129, 144, 150)",
      progressColor: "rgb(78, 158, 196)",
      barWidth: 2,
      barGap: 3,
      barRadius: 10,
      normalize: true,
      dragToSeek: true,
      sampleRate: 44100,
      // The two rulers of the app's earlier player: ticks above, times below.
      plugins: [
        trim,
        Timeline.create({ height: 15, insertPosition: "beforebegin", timeInterval: 0.2, primaryLabelInterval: 0, secondaryLabelInterval: 1, formatTimeCallback: () => "", style: RULER }),
        Timeline.create({ height: 15, timeInterval: 0.5, primaryLabelInterval: 60, secondaryLabelInterval: 1, formatTimeCallback: formatTime, style: RULER }),
      ],
    });
    surfer.current = ws;
    regions.current = trim;
    setPlaying(false);
    setTime(0);
    setDuration(0);
    setSelection(null);
    setProblem("");

    const follow = (r: Region) => setSelection({ start: r.start, end: r.end });
    const subscriptions = [
      ws.on("ready", () => {
        setDuration(ws.getDuration());
        ws.setVolume(live.current.volume);
        ws.setPlaybackRate(live.current.rate);
        if (live.current.autoplay) ws.play().catch(() => {}); // the browser may refuse before a click
      }),
      ws.on("timeupdate", setTime),
      ws.on("play", () => setPlaying(true)),
      ws.on("pause", () => setPlaying(false)),
      ws.on("finish", () => {
        if (live.current.looping) ws.play().catch(() => {});
        else setPlaying(false);
      }),
      trim.on("region-updated", follow),
      trim.on("region-clicked", (r, e) => {
        e.stopPropagation(); // not a seek
        r.play();
      }),
    ];
    let gone = false;
    ws.load(url).catch((e) => {
      if (!gone && e?.name !== "AbortError") setProblem("The clip could not be loaded.");
    });
    return () => {
      gone = true;
      subscriptions.forEach((off) => off());
      surfer.current = null;
      ws.destroy();
    };
  }, [url]);

  React.useEffect(() => {
    surfer.current?.setVolume(volume);
  }, [volume]);
  React.useEffect(() => {
    surfer.current?.setPlaybackRate(rate);
  }, [rate]);

  React.useEffect(() => {
    setFetched("");
    if (!subtitlesUrl) return;
    let gone = false;
    fetch(subtitlesUrl)
      .then((r) => (r.ok ? r.text() : ""))
      .then((text) => !gone && setFetched(text))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [subtitlesUrl]);

  const cues = React.useMemo(() => parseSubtitles(subtitles ?? fetched), [subtitles, fetched]);

  const toggle = () => void surfer.current?.playPause();
  const skip = (direction: 1 | -1) => surfer.current?.skip(direction * skipSeconds(duration, skipPercent));

  const onKeyDown = (e: React.KeyboardEvent) => {
    // The volume slider uses the arrows, and a focused button already answers Space.
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === "ArrowLeft") skip(-1);
    else if (e.key === "ArrowRight") skip(1);
    else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) toggle();
    else return;
    e.preventDefault();
  };

  const startTrim = () => {
    if (!regions.current || !duration) return;
    regions.current.clearRegions();
    const part = { start: duration / 4, end: (duration * 3) / 4 };
    regions.current.addRegion({ ...part, color: "rgba(78, 158, 196, 0.25)" });
    setSelection(part);
  };
  const stopTrim = () => {
    regions.current?.clearRegions();
    setSelection(null);
  };
  const applyTrim = async () => {
    if (!selection || !onTrim) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`The clip could not be read (${res.status}).`);
      const pcm = await decodePcm(await res.arrayBuffer());
      stopTrim();
      await onTrim(wavFile(slicePcm(pcm, selection.start, selection.end), stampedName(`${downloadName(url, name).replace(/\.[^.]*$/, "")}-trim`)));
    } catch (e: any) {
      setProblem(e?.message ?? String(e));
    }
  };

  const download = async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`The clip could not be read (${res.status}).`);
      const href = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = href;
      a.download = downloadName(url, name);
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (e: any) {
      setProblem(e?.message ?? String(e));
    }
  };

  return (
    <div className={cn("flex w-full min-w-0 flex-col gap-1 outline-hidden focus-visible:ring-2 focus-visible:ring-ring", className)} tabIndex={0} onKeyDown={onKeyDown} data-testid="enhanced-audio-player">
      <div ref={box} />
      <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
        <span data-testid="audio-time">{formatTime(time)}</span>
        <span data-testid="audio-duration">{formatTime(duration)}</span>
      </div>
      {cues.length > 0 && captions && (
        <p className="min-h-5 text-center text-sm" data-testid="audio-subtitle">
          {cueAt(cues, time)}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Tool title={volume ? "Mute" : "Unmute"} onClick={() => setVolume(volume ? 0 : startVolume || 0.4)}>
            {volume ? <Volume2Icon className="h-4 w-4" /> : <VolumeXIcon className="h-4 w-4" />}
          </Tool>
          <input type="range" min={0} max={1} step={0.01} value={volume} aria-label="Volume" onChange={(e) => setVolume(Number(e.target.value))} className="h-1 w-16 cursor-pointer accent-[rgb(52_128_163)]" />
          <Tool title="Playback speed" onClick={() => setRate(nextRate(rate))}>
            {rate}x
          </Tool>
        </div>
        <div className="flex items-center gap-1">
          <Tool title={`Back ${skipPercent}%`} onClick={() => skip(-1)}>
            <SkipBackIcon className="h-5 w-5" />
          </Tool>
          <Tool title={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? <PauseIcon className="h-7 w-7" /> : <PlayIcon className="h-7 w-7" />}
          </Tool>
          <Tool title={`Forward ${skipPercent}%`} onClick={() => skip(1)}>
            <SkipForwardIcon className="h-5 w-5" />
          </Tool>
          <Tool title="Loop" active={looping} onClick={() => setLooping(!looping)}>
            <RepeatIcon className="h-4 w-4" />
          </Tool>
        </div>
        <div className="flex items-center gap-1">
          {cues.length > 0 && (
            <Tool title="Subtitles" active={captions} onClick={() => setCaptions(!captions)}>
              <CaptionsIcon className="h-4 w-4" />
            </Tool>
          )}
          {onTrim &&
            (selection ? (
              <>
                <span className="text-xs tabular-nums text-muted-foreground">{(selection.end - selection.start).toFixed(1)} s</span>
                <Button type="button" size="sm" className="h-7" onClick={applyTrim}>
                  Trim
                </Button>
                <Button type="button" size="sm" variant="ghost" className="h-7" onClick={stopTrim}>
                  Cancel
                </Button>
              </>
            ) : (
              <Tool title="Trim" onClick={startTrim} disabled={!duration}>
                <ScissorsIcon className="h-4 w-4" />
              </Tool>
            ))}
          {onReset && !selection && (
            <Tool title="Undo trim" onClick={() => void onReset()}>
              <RotateCcwIcon className="h-4 w-4" />
            </Tool>
          )}
          {showDownload && (
            <Tool title={`Download ${downloadName(url, name)}`} onClick={download}>
              <DownloadIcon className="h-4 w-4" />
            </Tool>
          )}
        </div>
      </div>
      {problem && <p className="text-xs text-destructive">{problem}</p>}
    </div>
  );
};
