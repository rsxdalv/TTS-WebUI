import { MicIcon, PauseIcon, PlayIcon, SquareIcon } from "lucide-react";
import React from "react";

import { describeMicError } from "../../daw/recording/recordingHelpers";
import { Button } from "../ui/button";
import { concatPcm, decodePcm, encodeWav, formatTime, stampedName, wavFile, type Pcm } from "./audioUtils";

export type AudioRecorderProps = {
  onRecorded: (file: File) => void | Promise<void>;
  /** Live input: called with a short mono WAV every `chunkSeconds` while recording. */
  onChunk?: (wav: Blob) => void;
  chunkSeconds?: number;
};

type State = "idle" | "starting" | "recording" | "paused" | "saving";

type Session = {
  recorder: MediaRecorder;
  stream: MediaStream;
  context: AudioContext;
  parts: Blob[];
  frame: number;
  flush: () => void;
};

/** Records from a microphone: pick the device, pause and resume, and get a 16-bit WAV. */
export const AudioRecorder = ({ onRecorded, onChunk, chunkSeconds = 1 }: AudioRecorderProps) => {
  const [state, setState] = React.useState<State>("idle");
  const [devices, setDevices] = React.useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = React.useState("");
  const [elapsed, setElapsed] = React.useState(0);
  const [problem, setProblem] = React.useState("");
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const session = React.useRef<Session | null>(null);
  const alive = React.useRef(true);
  const callbacks = React.useRef({ onRecorded, onChunk });
  callbacks.current = { onRecorded, onChunk };

  // Device names are only given once the microphone was allowed, so the list is read again after that.
  const listDevices = React.useCallback(async () => {
    const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
    if (alive.current) setDevices(all.filter((d) => d.kind === "audioinput" && d.deviceId));
  }, []);

  const release = React.useCallback(() => {
    const s = session.current;
    session.current = null;
    if (!s) return;
    cancelAnimationFrame(s.frame);
    s.stream.getTracks().forEach((t) => t.stop());
    void s.context.close();
  }, []);

  React.useEffect(() => {
    alive.current = true;
    void listDevices().catch(() => {});
    return () => {
      alive.current = false;
      if (session.current) session.current.recorder.onstop = null;
      release();
    };
  }, [listDevices, release]);

  React.useEffect(() => {
    if (state !== "recording") return;
    const timer = setInterval(() => setElapsed((s) => s + 0.1), 100);
    return () => clearInterval(timer);
  }, [state]);

  const start = async () => {
    setProblem("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setProblem("The browser only gives the microphone to a secure page (localhost or https).");
      return;
    }
    setState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
      if (!alive.current) return stream.getTracks().forEach((t) => t.stop());
      void listDevices().catch(() => {});
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      // Live chunks need raw samples; MediaRecorder's pieces cannot be decoded one by one.
      let pending: Pcm[] = [];
      let pendingSeconds = 0;
      const flush = () => {
        if (pending.length) callbacks.current.onChunk?.(new Blob([encodeWav(concatPcm(pending))], { type: "audio/wav" }));
        pending = [];
        pendingSeconds = 0;
      };
      const recorder = new MediaRecorder(stream);
      if (callbacks.current.onChunk) {
        const tap = context.createScriptProcessor(4096, 1, 1);
        tap.onaudioprocess = (e) => {
          if (recorder.state !== "recording") return;
          const samples = e.inputBuffer.getChannelData(0).slice();
          pending.push({ rate: context.sampleRate, channels: [samples] });
          pendingSeconds += samples.length / context.sampleRate;
          if (pendingSeconds >= chunkSeconds) flush();
        };
        source.connect(tap);
        tap.connect(context.destination); // it only runs while connected; its output stays silent
      }

      const s: Session = { recorder, stream, context, parts: [], frame: 0, flush };
      session.current = s;

      const levels = new Uint8Array(analyser.fftSize);
      const history: number[] = [];
      const draw = () => {
        s.frame = requestAnimationFrame(draw);
        const g = canvas.current?.getContext("2d");
        if (!g || recorder.state !== "recording") return;
        analyser.getByteTimeDomainData(levels);
        const peak = levels.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 128;
        const { width, height } = g.canvas;
        history.push(peak);
        if (history.length > width / 4) history.shift();
        g.clearRect(0, 0, width, height);
        g.fillStyle = "rgb(78, 158, 196)";
        history.forEach((v, i) => {
          const h = Math.max(2, v * height);
          g.fillRect(i * 4, (height - h) / 2, 2, h);
        });
      };

      recorder.ondataavailable = (e) => e.data.size && s.parts.push(e.data);
      recorder.onstop = async () => {
        s.flush();
        const blob = new Blob(s.parts, { type: recorder.mimeType });
        release();
        setState("saving");
        try {
          await callbacks.current.onRecorded(wavFile(await decodePcm(blob), stampedName("recording")));
        } catch (e: any) {
          if (alive.current) setProblem(e?.message ?? String(e));
        }
        if (alive.current) setState("idle");
      };
      // A microphone that is unplugged ends the track: keep what was recorded.
      stream.getAudioTracks()[0]?.addEventListener("ended", () => recorder.state !== "inactive" && recorder.stop());
      setElapsed(0);
      recorder.start(250);
      setState("recording");
      draw();
    } catch (e) {
      release();
      setState("idle");
      setProblem(describeMicError(e));
    }
  };

  const active = state === "recording" || state === "paused";

  return (
    <div className="flex w-full flex-col items-center gap-2 p-2" data-testid="audio-recorder">
      <canvas ref={canvas} width={480} height={48} className={active ? "h-12 w-full max-w-lg" : "hidden"} />
      <div className="flex flex-wrap items-center justify-center gap-2">
        {!active ? (
          <Button type="button" size="sm" onClick={start} disabled={state !== "idle"}>
            <MicIcon className="mr-2 h-4 w-4" />
            {state === "saving" ? "Saving..." : state === "starting" ? "Starting..." : "Record"}
          </Button>
        ) : (
          <>
            <Button type="button" size="sm" variant="destructive" onClick={() => session.current?.recorder.stop()}>
              <SquareIcon className="mr-2 h-4 w-4" />
              Stop
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const r = session.current?.recorder;
                if (!r) return;
                if (r.state === "paused") {
                  r.resume();
                  setState("recording");
                } else {
                  r.pause();
                  setState("paused");
                }
              }}
            >
              {state === "paused" ? <PlayIcon className="mr-2 h-4 w-4" /> : <PauseIcon className="mr-2 h-4 w-4" />}
              {state === "paused" ? "Resume" : "Pause"}
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">{formatTime(elapsed)}</span>
          </>
        )}
        <select
          aria-label="Microphone"
          className="max-w-56 rounded-md border bg-background px-2 py-1 text-sm"
          value={deviceId}
          onChange={(e) => setDeviceId(e.target.value)}
          disabled={state !== "idle"}
        >
          <option value="">Default microphone</option>
          {devices.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `Microphone ${i + 1}`}
            </option>
          ))}
        </select>
      </div>
      {problem && <p className="text-center text-xs text-destructive">{problem}</p>}
    </div>
  );
};
