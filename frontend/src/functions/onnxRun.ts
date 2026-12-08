/**
 * The ONNX models that are not speech: what the Go side takes and answers
 * (core/internal/platform/onnx/handler_run.go) and how a picked file becomes the
 * WAV it wants.
 */
import type { OnnxShape } from "./onnxEngines";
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
 * The picked file as base64 WAV. Listening models get 16 kHz mono; processing
 * keeps up to two channels at the browser's rate, as separating stems needs them.
 */
export const audioForOnnx = async (file: File, shape: OnnxRunShape): Promise<{ base64: string; cut: boolean }> => {
  if (shape !== "process") return referenceClip(file, LISTEN_SECONDS, 16000);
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
