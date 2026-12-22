import { Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Entry } from "./types";

/** What the recording is: it comes from the voice's own publisher, not from running this build. */
const ABOUT = "Sample published with the Piper voice, recorded with the original model";

/** One sample at a time: starting a row's sample stops the one playing. */
let stopCurrent: (() => void) | null = null;

/** Plays entry.sample_url, small, in a row. Nothing is fetched until it is clicked. */
export const SampleButton = ({ entry }: { entry: Entry }) => {
  const url = entry.sample_url;
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  // A row that now shows another model, or is gone, stops sounding.
  useEffect(() => {
    setFailed(false);
    return () => {
      audio.current?.pause();
      audio.current = null;
      setPlaying(false);
    };
  }, [url]);

  if (!url) return null;

  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    setPlaying(false);
  };
  const play = () => {
    stopCurrent?.();
    const a = new Audio(url);
    audio.current = a;
    stopCurrent = stop;
    const fail = () => {
      if (audio.current !== a) return;
      stop();
      setFailed(true);
    };
    a.onended = stop;
    a.onerror = fail;
    setPlaying(true);
    setFailed(false);
    a.play().catch(fail);
  };

  const name = entry.title ?? entry.name;
  const label = playing ? `Stop the sample of ${name}` : `Play a sample of ${name}`;
  const Icon = playing ? Square : Play;
  return (
    <button
      type="button"
      className={`inline-flex size-7 shrink-0 items-center justify-center rounded-sm hover:bg-gray-200 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 dark:hover:bg-gray-700 ${
        failed ? "text-red-700 dark:text-red-400" : "text-sky-700 dark:text-sky-400"
      }`}
      aria-label={label}
      title={failed ? "The sample could not be loaded" : ABOUT}
      onClick={playing ? stop : play}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
};

/** The sample in the detail drawer, with room to say what it is. */
export const SamplePlayer = ({ entry }: { entry: Entry }) =>
  entry.sample_url ? (
    <figure className="m-0 flex flex-col gap-1">
      {/* key: another model's sample must not keep playing in the same element */}
      <audio key={entry.sample_url} controls preload="none" src={entry.sample_url} className="w-full" />
      <figcaption className="text-xs text-gray-600 dark:text-gray-400">{ABOUT}.</figcaption>
    </figure>
  ) : null;
