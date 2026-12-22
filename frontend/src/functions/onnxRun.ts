/**
 * The ONNX models that are not speech: what the Go side takes and answers
 * (core/internal/platform/onnx/handler_run.go) and how a picked file becomes the
 * WAV it wants.
 */
import { onnxHref, type OnnxEngine, type OnnxShape } from "./onnxEngines";
import { referenceClip, toBase64 } from "./referenceWav";

export type OnnxSegment = { start: number; end: number; label?: string; text?: string };
export type OnnxLabel = { name: string; score?: number };

/** POST transcribe and analyze. */
export type OnnxAnalysis = {
  text: string;
  segments: OnnxSegment[];
  labels: OnnxLabel[];
  seconds: number;
  folder: string;
  wav: string;
  /** The MIDI file kept beside the clip, from a model that writes one. */
  midi?: string;
};

/** POST process. */
export type OnnxProcessed = { folder: string; files: { name: string; wav: string; seconds: number }[] };

/** POST punctuate. */
export type OnnxText = { text: string };

export type OnnxResults = {
  transcribe: OnnxAnalysis;
  analyze: OnnxAnalysis;
  process: OnnxProcessed;
  punctuate: OnnxText;
};

export type OnnxRunShape = Exclude<OnnxShape, "speech">;

export const runOnnx = async <S extends OnnxRunShape>(
  shape: S,
  body: { package: string; audio?: string; input?: string; options?: Record<string, string> },
  signal?: AbortSignal
): Promise<OnnxResults[S]> => {
  const response = await fetch(`/api/go-data/onnx/${shape}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify(body),
  });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(answer.error ?? `${response.status}`);
  return answer as OnnxResults[S];
};

/** Longest clips the pages send; the Go side takes at most 48 MiB of WAV. */
export const LISTEN_SECONDS = 20 * 60;
export const PROCESS_SECONDS = 4 * 60;

/** A 16-bit PCM WAV with the channels interleaved. */
export const encodeWavChannels = (channels: Float32Array[], rate: number): Uint8Array => {
  const frames = channels[0].length;
  const data = frames * channels.length * 2;
  const out = new Uint8Array(44 + data);
  const v = new DataView(out.buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  v.setUint32(4, 36 + data, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, channels.length, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * channels.length * 2, true);
  v.setUint16(32, channels.length * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, data, true);
  for (let i = 0; i < frames; i++) {
    channels.forEach((c, ch) => {
      const s = Math.max(-1, Math.min(1, c[i]));
      v.setInt16(44 + (i * channels.length + ch) * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    });
  }
  return out;
};

/**
 * The picked file as base64 WAV. Listening models get mono at 16 kHz, or at the rate
 * the model says (fewer seconds then, to stay under the same size); processing
 * keeps up to two channels at the browser's rate, as separating stems needs them.
 */
export const audioForOnnx = async (file: File, shape: OnnxRunShape, rate = 16000): Promise<{ base64: string; cut: boolean }> => {
  if (shape !== "process") return referenceClip(file, Math.floor((LISTEN_SECONDS * 16000) / Math.max(16000, rate)), rate);
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
    const frames = Math.min(decoded.length, Math.round(PROCESS_SECONDS * decoded.sampleRate));
    const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) =>
      decoded.getChannelData(i).subarray(0, frames)
    );
    return { base64: toBase64(encodeWavChannels(channels, decoded.sampleRate)), cut: frames < decoded.length };
  } catch {
    throw new Error(`${file.name} is not audio this browser can read`);
  } finally {
    void ctx.close();
  }
};

/** The page that runs an installed model. */
export const onnxModelHref = onnxHref;

/** The field of one named option. With `choices` it is a list; empty is never sent, so the model's default applies. */
export type OnnxOptionField = {
  name: string;
  label: string;
  type: "text" | "number" | "lines" | "choice";
  choices?: [value: string, label: string][];
  hint?: string;
};

const same = (values: string[]): [string, string][] => values.map((v) => [v, v]);
const CANARY = same(["en", "de", "es", "fr"]);

const optionField = (kind: string, name: string): OnnxOptionField => {
  const text = (label: string, hint?: string): OnnxOptionField => ({ name, label, type: "text", hint });
  const number = (label: string, hint?: string): OnnxOptionField => ({ name, label, type: "number", hint });
  const choice = (label: string, choices: [string, string][], hint?: string): OnnxOptionField => ({ name, label, type: "choice", choices, hint });
  switch (name) {
    case "language":
      if (kind === "sense-voice") return choice("Language", same(["auto", "zh", "en", "ja", "ko", "yue"]));
      if (kind === "nemo") return choice("Spoken language", CANARY, "Empty: en.");
      if (kind === "asr-cohere") return text("Language", "A code such as en or de. Empty: en.");
      return text("Language", "A code such as en or de. Empty: the model decides.");
    case "target_language":
      return choice("Write in", CANARY, "Empty: en.");
    case "task":
      return choice("Task", [["transcribe", "transcribe"], ["translate", "translate to English"]], "English-only models only transcribe.");
    case "itn":
      return choice("Write numbers as digits", [["true", "yes"], ["false", "no"]]);
    case "hotwords":
      return text("Hotwords", "Words to expect, separated by commas.");
    case "num_speakers":
      return number("Number of speakers", "Empty: found from the clip.");
    case "threshold":
      return kind === "kws"
        ? number("Detection threshold", "Empty: 0.25.")
        : number("Clustering threshold", "Used when the number of speakers is empty. Smaller finds more speakers. Empty: 0.5.");
    case "score":
      return number("Keyword boost", "Empty: 1.");
    case "keywords":
      return {
        name,
        label: "Keywords",
        type: "lines",
        hint: "One phrase per line, split into the model's own pieces as in its keywords.txt. Empty: the model's example list.",
      };
    case "onset_threshold":
      return number("Note start threshold", "0.05 to 0.95. Higher finds fewer note starts. Empty: 0.5.");
    case "frame_threshold":
      return number("Note hold threshold", "0.05 to 0.95. Higher ends notes sooner. Empty: 0.3.");
    case "minimum_note_length":
      return number("Shortest note (ms)", "Empty: 128.");
    case "minimum_frequency":
      return number("Lowest pitch (Hz)", "20 to 5000. Empty: no limit.");
    case "maximum_frequency":
      return number("Highest pitch (Hz)", "20 to 5000. Empty: no limit.");
    case "top_k":
      return number("Number of tags", "1 to 50. Empty: 5.");
    default:
      return text(name);
  }
};

/** The option fields of a model: what the Go side says its kind takes. */
export const onnxOptionFields = (e: Pick<OnnxEngine, "kind" | "package" | "options">): OnnxOptionField[] => {
  // of the NeMo models only Canary reads the languages
  if (e.kind === "nemo" && !e.package.includes("canary")) return [];
  return (e.options ?? []).map((name) => optionField(e.kind ?? "", name));
};

/** What to send: only the filled fields of this model, or undefined. */
export const onnxOptions = (fields: OnnxOptionField[], values: Record<string, string>): Record<string, string> | undefined => {
  const filled = fields.map((f) => [f.name, (values[f.name] ?? "").trim()]).filter(([, v]) => v !== "");
  return filled.length ? Object.fromEntries(filled) : undefined;
};
