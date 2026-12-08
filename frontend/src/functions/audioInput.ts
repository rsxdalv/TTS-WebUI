/**
 * The input of the audio.cpp "process" tasks (voice conversion, stem separation) as the control API wants
 * it: a 16-bit PCM WAV, base64. Unlike the reference clip of voice cloning (referenceWav.ts: 30 s, mono,
 * 24 kHz) this keeps what the file has, the sample rate and up to two channels (a stereo mix is what a
 * separation model separates), and is cut only when it would not fit MAX_INPUT_WAV_BYTES.
 *
 * A WAV that is already 16-bit PCM and fits goes through byte for byte. Anything else (mp3, flac, ogg,
 * m4a, 24-bit or float WAV) is decoded by the browser and re-encoded.
 */
import { toBase64 } from "./referenceWav";

/**
 * The most a request carries as the input WAV: 32 MiB, about 3 minutes of 44.1 kHz stereo. The base64 body is a
 * third bigger (about 43 MiB), which is what the Go route has to accept for `audio`.
 */
export const MAX_INPUT_WAV_BYTES = 32 << 20;

/** What the header of a WAV says. `pcm16` is true for the one format that passes through untouched. */
export type WavInfo = {
  channels: number;
  rate: number;
  bits: number;
  /** The format tag: 1 is PCM, 3 is float, 0xfffe is "extensible". */
  format: number;
  dataBytes: number;
  seconds: number;
  pcm16: boolean;
};

const tag = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

/** Reads the header of a RIFF/WAVE file by walking its chunks; null when it is not one. */
export const parseWav = (bytes: Uint8Array): WavInfo | null => {
  if (bytes.length < 12 || tag(bytes, 0) !== "RIFF" || tag(bytes, 8) !== "WAVE") return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fmt: { format: number; channels: number; rate: number; bits: number } | null = null;
  let at = 12;
  while (at + 8 <= bytes.length) {
    const id = tag(bytes, at);
    const size = v.getUint32(at + 4, true);
    const body = at + 8;
    if (id === "fmt " && body + 16 <= bytes.length) {
      fmt = {
        format: v.getUint16(body, true),
        channels: v.getUint16(body + 2, true),
        rate: v.getUint32(body + 4, true),
        bits: v.getUint16(body + 14, true),
      };
    } else if (id === "data") {
      if (!fmt || fmt.channels < 1 || fmt.rate < 1 || fmt.bits < 8) return null;
      // A streamed WAV can say 0 or 0xffffffff for the size: the data is what is left.
      const left = bytes.length - body;
      const dataBytes = size === 0 || size > left ? left : size;
      return {
        ...fmt,
        dataBytes,
        seconds: dataBytes / (fmt.channels * (fmt.bits / 8)) / fmt.rate,
        pcm16: fmt.format === 1 && fmt.bits === 16,
      };
    }
    at = body + size + (size % 2); // chunks are padded to an even size
  }
  return null;
};

/** A 16-bit PCM WAV of the channels (each -1..1, all the same length), interleaved. */
export const encodeWavPcm16 = (channels: Float32Array[], rate: number): Uint8Array => {
  const n = channels.length;
  const frames = n === 0 ? 0 : channels[0].length;
  const out = new Uint8Array(44 + frames * n * 2);
  const v = new DataView(out.buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  v.setUint32(4, 36 + frames * n * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, n, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * n * 2, true);
  v.setUint16(32, n * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, frames * n * 2, true);
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < n; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      v.setInt16(at, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      at += 2;
    }
  }
  return out;
};

/** The size of a 16-bit WAV of that many seconds (rounded up to whole frames). */
export const wavSize = (seconds: number, rate: number, channels: number): number =>
  44 + Math.ceil(seconds * rate) * channels * 2;

/**
 * What of a recording goes into the request: both channels (at most two), cut to the first part only
 * when the whole would be over `cap` bytes. A separation model wants the stereo mix, so channels are never
 * dropped to make room: the end is cut instead, and the person is told.
 */
export const planInput = (
  seconds: number,
  channels: number,
  rate: number,
  cap = MAX_INPUT_WAV_BYTES
): { channels: number; seconds: number; cut: boolean } => {
  const ch = Math.max(1, Math.min(2, channels));
  if (wavSize(seconds, rate, ch) <= cap) return { channels: ch, seconds, cut: false };
  const frames = Math.max(1, Math.floor((cap - 44) / (ch * 2)));
  return { channels: ch, seconds: frames / rate, cut: true };
};

export type InputAudio = {
  base64: string;
  seconds: number;
  channels: number;
  rate: number;
  /** The end was cut to fit MAX_INPUT_WAV_BYTES: `seconds` is what was kept. */
  cut: boolean;
  /** The file was sent as it was (16-bit PCM WAV) and not decoded. */
  passthrough: boolean;
};

/** Decodes an audio file into the base64 WAV of an audio.cpp process request. */
export const inputAudio = async (file: File, cap = MAX_INPUT_WAV_BYTES): Promise<InputAudio> => {
  const raw = new Uint8Array(await file.arrayBuffer());
  const info = parseWav(raw);
  if (info && info.pcm16 && info.channels <= 2) {
    const plan = planInput(info.seconds, info.channels, info.rate, cap);
    if (!plan.cut && raw.length <= cap) {
      return { base64: toBase64(raw), seconds: info.seconds, channels: info.channels, rate: info.rate, cut: false, passthrough: true };
    }
  }
  // Ask for the file's own rate when it is a WAV (a context of another rate would resample it).
  let ctx: AudioContext;
  try {
    ctx = info && info.rate >= 8000 && info.rate <= 96000 ? new AudioContext({ sampleRate: info.rate }) : new AudioContext();
  } catch {
    ctx = new AudioContext();
  }
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  } catch {
    throw new Error(`${file.name} is not audio this browser can read`);
  } finally {
    void ctx.close();
  }
  const plan = planInput(decoded.duration, decoded.numberOfChannels, decoded.sampleRate, cap);
  const frames = Math.min(decoded.length, Math.max(1, Math.round(plan.seconds * decoded.sampleRate)));
  const chans: Float32Array[] = [];
  for (let c = 0; c < plan.channels; c++) {
    chans.push(decoded.getChannelData(Math.min(c, decoded.numberOfChannels - 1)).subarray(0, frames));
  }
  return {
    base64: toBase64(encodeWavPcm16(chans, decoded.sampleRate)),
    seconds: frames / decoded.sampleRate,
    channels: plan.channels,
    rate: decoded.sampleRate,
    cut: plan.cut,
    passthrough: false,
  };
};
