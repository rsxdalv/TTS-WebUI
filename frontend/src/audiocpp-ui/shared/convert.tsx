/**
 * Shared parts of the conversion and separation studios: the input file with what will really be sent, the target
 * voice, the list of what comes out, a mixer for the stems of the newest take, and the two page layouts.
 */
import React from "react";
import { PauseIcon, PlayIcon } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Slider } from "../../components/ui/slider";
import { claimPlayback, clock, releasePlayback } from "../../components/useWavesurfer";
import { inputAudio } from "../../functions/audioInput";
import { inputNote } from "../../functions/audiocppProcess";
import { errorText } from "../../functions/goData";
import { cn } from "../../lib/utils";
import {
  AudioDrop,
  Chips,
  GenerateBar,
  MoreOptions,
  OutputPanel,
  Panel,
  ReferencePanel,
  Studio,
  Takes,
} from "../kit";
import type { Run, TakeFile } from "../useRun";

/** The file to work on, with a note when it was decoded or its end was cut to fit a request (about 3 minutes of stereo). */
export const ConvertInput = ({ run, title = "Input audio", hint }: { run: Run; title?: string; hint?: string }) => {
  const [note, setNote] = React.useState("");
  const file = run.input;
  React.useEffect(() => {
    let live = true;
    setNote("");
    if (file)
      inputAudio(file)
        .then((a) => live && setNote(inputNote(a)))
        .catch((e) => live && setNote(errorText(e)));
    return () => {
      live = false;
    };
  }, [file]);
  return (
    <Panel title={title} description={hint}>
      <AudioDrop file={file} onFile={run.setInput} label="Drop an audio file or click to choose" />
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </Panel>
  );
};

/** The voice a conversion model converts to. Draws nothing for a model that takes no reference clip. */
export const TargetVoice = ({ run, hint }: { run: Run; hint?: string }) => (
  <ReferencePanel
    run={run}
    title="Target voice"
    hint={
      hint ??
      "A clip of the voice you want to hear: 6 to 30 seconds of clean speech from one person. The first 30 seconds are used. The clip is not saved."
    }
  />
);

export type Stem = { label: string; note?: string };

/** What a run writes, before there is a result. */
export const StemList = ({ title = "What comes out", description, stems }: { title?: string; description?: string; stems: Stem[] }) => (
  <Panel title={title} description={description}>
    <ul className="grid gap-2 sm:grid-cols-2">
      {stems.map((s) => (
        <li key={s.label} className="rounded-md border p-2">
          <div className="text-sm font-medium">{s.label}</div>
          {s.note && <div className="text-xs text-muted-foreground">{s.note}</div>}
        </li>
      ))}
    </ul>
  </Panel>
);

// ---- mixer ----

type Engine = {
  ctx: AudioContext;
  buffers: AudioBuffer[];
  gains: GainNode[];
  sources: AudioBufferSourceNode[];
  startedAt: number;
};

const Mixer = ({ files }: { files: TakeFile[] }) => {
  const [volume, setVolume] = React.useState(() => files.map(() => 1));
  const [muted, setMuted] = React.useState(() => files.map(() => false));
  const [solo, setSolo] = React.useState<number | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [position, setPosition] = React.useState(0);
  const [error, setError] = React.useState("");
  const duration = Math.max(0.1, ...files.map((f) => f.seconds));
  const engine = React.useRef<Engine | null>(null);
  const alive = React.useRef(true);
  const level = (i: number) => (muted[i] || (solo !== null && solo !== i) ? 0 : volume[i]);
  const levels = files.map((_, i) => level(i));
  const latest = React.useRef(levels);
  latest.current = levels;

  const silence = () => {
    engine.current?.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // already stopped
      }
      s.disconnect();
    });
    if (engine.current) engine.current.sources = [];
  };
  const pause = () => {
    silence();
    if (alive.current) setPlaying(false);
  };
  const pauseRef = React.useRef(pause);
  pauseRef.current = pause;
  const me = React.useRef({ pause: () => pauseRef.current() });

  React.useEffect(() => {
    alive.current = true;
    const player = me.current;
    return () => {
      alive.current = false;
      silence();
      void engine.current?.ctx.close();
      engine.current = null;
      releasePlayback(player);
    };
  }, []);

  React.useEffect(() => {
    engine.current?.gains.forEach((g, i) => (g.gain.value = levels[i]));
  });

  const load = async (): Promise<Engine | null> => {
    if (engine.current) return engine.current;
    const ctx = new AudioContext();
    try {
      const buffers = await Promise.all(
        files.map(async (f) => {
          const r = await fetch(f.url);
          if (!r.ok) throw new Error(`${f.name}: ${r.status} ${r.statusText}`);
          return ctx.decodeAudioData(await r.arrayBuffer());
        })
      );
      if (!alive.current) {
        void ctx.close();
        return null;
      }
      const gains = buffers.map(() => {
        const g = ctx.createGain();
        g.connect(ctx.destination);
        return g;
      });
      engine.current = { ctx, buffers, gains, sources: [], startedAt: 0 };
      return engine.current;
    } catch (e) {
      void ctx.close();
      throw e;
    }
  };

  const start = async (from: number) => {
    setError("");
    setLoading(true);
    try {
      const e = await load();
      if (!e) return;
      silence();
      claimPlayback(me.current);
      await e.ctx.resume();
      e.sources = e.buffers.map((buffer, i) => {
        const s = e.ctx.createBufferSource();
        s.buffer = buffer;
        e.gains[i].gain.value = latest.current[i];
        s.connect(e.gains[i]);
        s.start(0, Math.min(from, buffer.duration));
        return s;
      });
      e.startedAt = e.ctx.currentTime - from;
      setPlaying(true);
    } catch (err) {
      if (alive.current) setError(errorText(err));
    } finally {
      if (alive.current) setLoading(false);
    }
  };

  React.useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const e = engine.current;
      if (!e) return;
      const at = e.ctx.currentTime - e.startedAt;
      if (at >= duration) {
        pauseRef.current();
        setPosition(0);
      } else setPosition(at);
    }, 100);
    return () => clearInterval(timer);
  }, [playing, duration]);

  const seek = (to: number) => {
    setPosition(to);
    if (playing) void start(to);
  };

  const vocals = files.findIndex((f) => f.name === "Vocals");
  const all = () => {
    setSolo(null);
    setMuted(files.map(() => false));
    setVolume(files.map(() => 1));
  };

  return (
    <Panel
      title="Mixer"
      description="The stems of the newest result, played together. Mute or solo them to hear a mix; the saved files do not change."
      actions={
        vocals >= 0 && (
          <Chips
            items={[
              { label: "Everything", value: "all" },
              { label: "Karaoke", value: "karaoke", title: "Mute the vocals" },
              { label: "Vocals only", value: "vocals" },
            ]}
            onPick={(v) => {
              all();
              if (v === "karaoke") setMuted(files.map((_, i) => i === vocals));
              if (v === "vocals") setSolo(vocals);
            }}
          />
        )
      }
    >
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          disabled={loading}
          aria-label={playing ? "Pause the mix" : "Play the mix"}
          onClick={() => (playing ? pause() : void start(position))}
        >
          {playing ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
        </Button>
        <Slider aria-label="Position" min={0} max={duration} step={0.1} value={[position]} onValueChange={([v]) => seek(v)} />
        <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          {loading ? "loading..." : `${clock(position)} / ${clock(duration)}`}
        </span>
      </div>
      <ul className="flex flex-col gap-1">
        {files.map((f, i) => (
          <li key={f.url} className="grid grid-cols-[8rem_auto_1fr] items-center gap-3">
            <span className={cn("truncate text-sm", levels[i] === 0 && "text-muted-foreground line-through")}>{f.name}</span>
            <span className="flex gap-1">
              <Button
                size="sm"
                variant={muted[i] ? "default" : "outline"}
                aria-pressed={muted[i]}
                title={`Mute ${f.name}`}
                onClick={() => setMuted((m) => m.map((x, j) => (j === i ? !x : x)))}
              >
                M
              </Button>
              <Button
                size="sm"
                variant={solo === i ? "default" : "outline"}
                aria-pressed={solo === i}
                title={`Solo ${f.name}`}
                onClick={() => setSolo((s) => (s === i ? null : i))}
              >
                S
              </Button>
            </span>
            <Slider
              aria-label={`${f.name} volume`}
              min={0}
              max={1.5}
              step={0.05}
              value={[volume[i]]}
              onValueChange={([v]) => setVolume((all) => all.map((x, j) => (j === i ? v : x)))}
            />
          </li>
        ))}
      </ul>
      {error && <span className="text-sm text-red-600">{error}</span>}
    </Panel>
  );
};

/** The mixer of the newest result; nothing while there is none, or it has one file. */
export const StemMixer = ({ run }: { run: Run }) => {
  const take = run.takes[0];
  return take && take.files.length > 1 ? <Mixer key={`${take.at}-${take.folder}`} files={take.files} /> : null;
};

// ---- layouts ----

/**
 * A separation page: the mix on the left, the run and its stems on the right, mixer and earlier takes below.
 * `options` replaces the folded list of request options (end it with MoreOptions if options may be left over).
 */
export const SeparatorStudio = ({
  run,
  stems,
  inputTitle = "Mix",
  inputHint,
  options,
  extra,
}: {
  run: Run;
  stems: Stem[];
  inputTitle?: string;
  inputHint?: string;
  options?: React.ReactNode;
  /** More cards under the stem list. */
  extra?: React.ReactNode;
}) => (
  <Studio
    left={
      <>
        <ConvertInput run={run} title={inputTitle} hint={inputHint} />
        <StemList stems={stems} />
        {extra}
      </>
    }
    right={
      <>
        {options ?? <MoreOptions run={run} />}
        <GenerateBar run={run} label="Separate" />
        <OutputPanel run={run} label="Separated audio" />
      </>
    }
    below={
      <>
        <StemMixer run={run} />
        <Takes run={run} />
      </>
    }
  />
);

/** A conversion page: source and target voice on the left, settings, run and result on the right. */
export const ConverterStudio = ({
  run,
  sourceTitle = "Source speech",
  sourceHint,
  targetHint,
  target,
  options,
  extra,
  action = "Convert voice",
}: {
  run: Run;
  sourceTitle?: string;
  sourceHint?: string;
  targetHint?: string;
  /** Replaces the target voice card (a model with built-in voices). */
  target?: React.ReactNode;
  options?: React.ReactNode;
  /** More cards under the target voice. */
  extra?: React.ReactNode;
  action?: string;
}) => (
  <Studio
    left={
      <>
        <ConvertInput run={run} title={sourceTitle} hint={sourceHint} />
        {target ?? <TargetVoice run={run} hint={targetHint} />}
        {extra}
      </>
    }
    right={
      <>
        {options ?? <MoreOptions run={run} />}
        <GenerateBar run={run} label={action} />
        <OutputPanel run={run} label="Converted voice" />
      </>
    }
    below={<Takes run={run} />}
  />
);
