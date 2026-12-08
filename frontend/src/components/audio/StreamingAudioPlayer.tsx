import { SquareIcon } from "lucide-react";
import React from "react";

import { AudioPlayer } from "../MemoizedWaveSurferPlayer";
import { Button } from "../ui/button";
import { concatPcm, encodeWav, formatTime, type Pcm } from "./audioUtils";

export type StreamingAudioPlayerProps = {
  /** Pieces of audio as they are made; each piece is a whole audio file (a short WAV, say). */
  stream: AsyncIterable<Blob | ArrayBuffer> | null;
  name?: string;
};

/**
 * Plays audio while it is still being made, one piece after the other without gaps, and shows the
 * whole clip in the normal player when the stream ends.
 */
export const StreamingAudioPlayer = ({ stream, name }: StreamingAudioPlayerProps) => {
  const [received, setReceived] = React.useState(0);
  const [done, setDone] = React.useState("");
  const [running, setRunning] = React.useState(false);
  const [problem, setProblem] = React.useState("");
  const stop = React.useRef<() => void>(() => {});

  React.useEffect(() => {
    setReceived(0);
    setDone("");
    setProblem("");
    if (!stream) return;

    const context = new AudioContext();
    const pieces: Pcm[] = [];
    let queuedUntil = 0;
    let stopped = false;
    let whole = "";
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    const close = () => context.state !== "closed" && void context.close();
    const finish = () => {
      if (!pieces.length) return;
      whole = URL.createObjectURL(new Blob([encodeWav(concatPcm(pieces))], { type: "audio/wav" }));
      setDone(whole);
    };
    stop.current = () => {
      if (stopped) return;
      stopped = true;
      setRunning(false);
      finish();
      close();
    };
    setRunning(true);

    void (async () => {
      try {
        await context.resume();
        for await (const chunk of stream) {
          if (stopped) return;
          const bytes = chunk instanceof Blob ? await chunk.arrayBuffer() : chunk.slice(0);
          const buffer = await context.decodeAudioData(bytes);
          if (stopped) return;
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.connect(context.destination);
          queuedUntil = Math.max(queuedUntil, context.currentTime);
          source.start(queuedUntil);
          queuedUntil += buffer.duration;
          pieces.push({ rate: buffer.sampleRate, channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice()) });
          setReceived((s) => s + buffer.duration);
        }
        if (stopped) return;
        setRunning(false);
        finish();
        closeTimer = setTimeout(close, Math.max(0, queuedUntil - context.currentTime) * 1000 + 100);
      } catch (e: any) {
        if (stopped) return;
        setProblem(e?.message ?? String(e));
        stop.current();
      }
    })();

    return () => {
      stopped = true;
      clearTimeout(closeTimer);
      close();
      if (whole) URL.revokeObjectURL(whole);
    };
  }, [stream]);

  return (
    <div className="flex w-full flex-col gap-2" data-testid="streaming-audio-player">
      {running && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span data-testid="stream-received">Streaming... {formatTime(received)} received</span>
          <Button type="button" size="sm" variant="outline" onClick={() => stop.current()}>
            <SquareIcon className="mr-2 h-4 w-4" />
            Stop
          </Button>
        </div>
      )}
      {done && <AudioPlayer advanced url={done} downloadName={name} />}
      {problem && <p className="text-xs text-destructive">{problem}</p>}
    </div>
  );
};
