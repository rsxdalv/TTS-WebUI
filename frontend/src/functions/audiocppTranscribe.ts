/** Speech to text with an audio.cpp model (POST /api/go-data/audiocpp/transcribe), and what to do with the answer. */
import { goSendJson } from "./goData";

/** The recording is sent as a mono WAV at this rate; the server takes at most 48 MiB of it. */
export const TRANSCRIBE_RATE = 16000;
export const TRANSCRIBE_MAX_SECONDS = 25 * 60;

export type TranscriptSpan = { start: number; end: number; text: string; speaker?: string };

export type Transcript = {
  model: string;
  text: string;
  language?: string;
  /** Length of the audio. */
  seconds: number;
  /** Timed pieces and words, when the model gives them. */
  segments?: TranscriptSpan[];
  words?: TranscriptSpan[];
  /** The recording was longer than TRANSCRIBE_MAX_SECONDS and was cut. */
  cut?: boolean;
};

export type TranscribeBody = {
  model: string;
  /** A base64 WAV. */
  audio: string;
  language?: string;
  options?: Record<string, number | boolean | string>;
};

export const runTranscribe = (body: TranscribeBody) =>
  goSendJson<Transcript>("POST", "/api/go-data/audiocpp/transcribe", body);

/** 75.5 -> "1:15", 3675 -> "1:01:15". */
export const clock = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};

const cueTime = (seconds: number, sep: "," | ".") => {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}${sep}${pad(ms % 1000, 3)}`;
};

/** SubRip or WebVTT of the timed pieces; "" when the model gave no times. */
export const subtitles = (t: Transcript, format: "srt" | "vtt"): string => {
  const segments = t.segments ?? [];
  if (segments.length === 0) return "";
  const sep = format === "srt" ? "," : ".";
  const cues = segments.map((s, i) => {
    const line = s.speaker ? `${s.speaker}: ${s.text}` : s.text;
    return `${format === "srt" ? `${i + 1}\n` : ""}${cueTime(s.start, sep)} --> ${cueTime(s.end, sep)}\n${line}\n`;
  });
  return (format === "vtt" ? "WEBVTT\n\n" : "") + cues.join("\n");
};
