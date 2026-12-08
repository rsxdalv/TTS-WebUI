import React from "react";

import { EnhancedAudioInput } from "../../components/audio/EnhancedAudioInput";
import { EnhancedAudioPlayer } from "../../components/audio/EnhancedAudioPlayer";
import { StreamingAudioPlayer } from "../../components/audio/StreamingAudioPlayer";
import { encodeWav } from "../../components/audio/audioUtils";
import { Button } from "../../components/ui/button";

const RATE = 24000;

/** A beeping tone made here, so the page needs no model and no file. */
const tone = (seconds: number, hz: number): Blob => {
  const samples = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < samples.length; i++) {
    const t = i / RATE;
    samples[i] = 0.5 * Math.sin(2 * Math.PI * hz * t) * Math.min(1, (t % 1) * 20, (1 - (t % 1)) * 4);
  }
  return new Blob([encodeWav({ rate: RATE, channels: [samples] })], { type: "audio/wav" });
};

const SUBTITLES = Array.from({ length: 8 }, (_, i) => ({ text: `Second ${i + 1} of the test tone`, timestamp: [i, i + 0.99] }));

async function* beeps() {
  for (let i = 0; i < 6; i++) {
    yield tone(1, 330 + i * 55);
    await new Promise((r) => setTimeout(r, 600));
  }
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex flex-col gap-2 rounded-md border p-3">
    <h2 className="font-semibold">{title}</h2>
    {children}
  </section>
);

/** Every feature of the enhanced player and input on one page, without a model. */
export default function AudioPlayerDemo() {
  const [clip, setClip] = React.useState("");
  const [input, setInput] = React.useState<{ url: string; name: string }>();
  const [stream, setStream] = React.useState<AsyncIterable<Blob> | null>(null);
  const [chunks, setChunks] = React.useState(0);

  React.useEffect(() => {
    const url = URL.createObjectURL(tone(8, 440));
    setClip(url);
    return () => URL.revokeObjectURL(url);
  }, []);

  React.useEffect(() => () => void (input && URL.revokeObjectURL(input.url)), [input]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">Enhanced audio player</h1>
      <Section title="Player: speed, loop, skip, arrow keys, subtitles, download">
        {clip && <EnhancedAudioPlayer url={clip} name="test-tone.wav" subtitles={SUBTITLES} />}
      </Section>
      <Section title="Input: upload or record, trim, undo (1 to 60 seconds)">
        <EnhancedAudioInput
          url={input?.url}
          name={input?.name}
          minLength={1}
          maxLength={60}
          showDownload
          onChunk={() => setChunks((n) => n + 1)}
          onFile={(file) => {
            setInput(file ? { url: URL.createObjectURL(file), name: file.name } : undefined);
          }}
        />
        <p className="text-xs text-muted-foreground">
          Live chunks received while recording: <span data-testid="live-chunks">{chunks}</span>
        </p>
      </Section>
      <Section title="Streaming output">
        <Button type="button" className="self-start" onClick={() => setStream(beeps())}>
          Start a test stream
        </Button>
        <StreamingAudioPlayer stream={stream} name="stream.wav" />
      </Section>
    </div>
  );
}
