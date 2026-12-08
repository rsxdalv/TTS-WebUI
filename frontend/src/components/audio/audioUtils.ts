/** Helpers of the enhanced audio player and input. Everything above `decodePcm` is pure. */

export const PLAYBACK_RATES = [0.5, 1, 1.5, 2];

export const nextRate = (rate: number): number =>
  PLAYBACK_RATES[(PLAYBACK_RATES.indexOf(rate) + 1) % PLAYBACK_RATES.length];

/** m:ss (h:mm:ss from an hour up). */
export const formatTime = (seconds: number): string => {
  // A decoder can give 7.99998 s for an 8 s clip, hence the small margin.
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds + 0.05) : 0;
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
};

/** How far one skip goes: `percent` of the clip (Gradio's default is 5). */
export const skipSeconds = (duration: number, percent = 5): number =>
  duration > 0 ? (duration * (percent > 0 ? percent : 5)) / 100 : 0;

export type Cue = { start: number; end: number; text: string };

const stamp = (s: string): number => {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:[.,]\d+)?)/.exec(s.trim());
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3].replace(",", ".")) : NaN;
};

const cueOf = (item: any): Cue | null => {
  if (!item || typeof item.text !== "string") return null;
  const [start, end] = Array.isArray(item.timestamp) ? item.timestamp : [item.start, item.end];
  return typeof start === "number" && typeof end === "number" ? { start, end, text: item.text } : null;
};

/** Subtitles as SRT or VTT text, JSON text, or a list of `{ text, timestamp: [start, end] }`. */
export const parseSubtitles = (input: unknown): Cue[] => {
  if (Array.isArray(input)) return input.map(cueOf).filter((c): c is Cue => !!c);
  if (typeof input !== "string") return [];
  if (input.trimStart().startsWith("[")) {
    try {
      return parseSubtitles(JSON.parse(input));
    } catch {
      return [];
    }
  }
  return input
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .flatMap((block): Cue[] => {
      const lines = block.split("\n");
      const at = lines.findIndex((l) => l.includes("-->"));
      if (at < 0) return [];
      const [from, to] = lines[at].split("-->");
      const start = stamp(from);
      const end = stamp(to);
      const text = lines.slice(at + 1).join(" ").replace(/<[^>]*>/g, "").trim();
      return Number.isNaN(start) || Number.isNaN(end) || !text ? [] : [{ start, end, text }];
    });
};

export const cueAt = (cues: Cue[], time: number): string =>
  cues.find((c) => time >= c.start && time <= c.end)?.text ?? "";

/** Why a clip of this length cannot be used, or null. */
export const lengthProblem = (seconds: number, min?: number | null, max?: number | null): string | null => {
  if (min != null && seconds < min) return `The clip is ${seconds.toFixed(1)} s long; it must be at least ${min} s.`;
  if (max != null && seconds > max) return `The clip is ${seconds.toFixed(1)} s long; it must be at most ${max} s.`;
  return null;
};

export type Pcm = { rate: number; channels: Float32Array[] };

export const pcmSeconds = (pcm: Pcm): number => (pcm.channels[0]?.length ?? 0) / pcm.rate;

export const slicePcm = (pcm: Pcm, start: number, end: number): Pcm => {
  const from = Math.max(0, Math.round(start * pcm.rate));
  const to = Math.max(from, Math.round(end * pcm.rate));
  return { rate: pcm.rate, channels: pcm.channels.map((c) => c.slice(from, to)) };
};

/** Pieces one after another (all at the first piece's rate and channel count). */
export const concatPcm = (pieces: Pcm[]): Pcm => {
  const first = pieces[0];
  if (!first) return { rate: 44100, channels: [new Float32Array(0)] };
  const total = pieces.reduce((n, p) => n + p.channels[0].length, 0);
  const channels = first.channels.map((_, ch) => {
    const out = new Float32Array(total);
    let at = 0;
    for (const p of pieces) {
      out.set(p.channels[ch] ?? p.channels[0], at);
      at += p.channels[0].length;
    }
    return out;
  });
  return { rate: first.rate, channels };
};

/** A 16-bit PCM WAV, channels interleaved. */
export const encodeWav = ({ rate, channels }: Pcm): Uint8Array => {
  const count = Math.max(1, channels.length);
  const frames = channels[0]?.length ?? 0;
  const dataBytes = frames * count * 2;
  const out = new Uint8Array(44 + dataBytes);
  const v = new DataView(out.buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, count, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * count * 2, true);
  v.setUint16(32, count * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, dataBytes, true);
  let at = 44;
  for (let i = 0; i < frames; i++)
    for (let ch = 0; ch < count; ch++) {
      const s = Math.max(-1, Math.min(1, channels[ch][i]));
      v.setInt16(at, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      at += 2;
    }
  return out;
};

const AUDIO_NAME = /\.(wav|mp3|flac|ogg|opus|m4a|aac|webm)$/i;

/** The name a download is saved under: the given one, else the file the address names, else audio.wav. */
export const downloadName = (url: string, name?: string): string => {
  const last = (s: string) => s.replace(/\\/g, "/").split("/").pop() ?? "";
  if (name && AUDIO_NAME.test(name)) return last(name);
  let path = url.startsWith("blob:") || url.startsWith("data:") ? "" : url.split(/[?#]/)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // a stray "%": keep the address as it is
  }
  const file = last(path.replace(/^.*\/file=/, ""));
  if (AUDIO_NAME.test(file)) return file;
  return name ? `${last(name)}.wav` : "audio.wav";
};

/** `base-20261208-031500.wav`: recordings and trims must not overwrite each other in the upload folder. */
export const stampedName = (base: string, now = new Date()): string => {
  const two = (n: number) => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
  const time = `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  return `${base.replace(/\.[^.]*$/, "") || "audio"}-${day}-${time}.wav`;
};

/** The sample rate a RIFF/WAVE header names, so decoding does not resample a WAV. */
const wavRate = (bytes: ArrayBuffer): number | undefined => {
  if (bytes.byteLength < 44) return undefined;
  const v = new DataView(bytes);
  if (v.getUint32(0) !== 0x52494646 || v.getUint32(12) !== 0x666d7420) return undefined;
  const rate = v.getUint32(24, true);
  return rate >= 8000 && rate <= 96000 ? rate : undefined;
};

/** Any audio the browser can read, as samples. */
export const decodePcm = async (data: Blob | ArrayBuffer): Promise<Pcm> => {
  const bytes = data instanceof Blob ? await data.arrayBuffer() : data;
  const rate = wavRate(bytes);
  const ctx = new AudioContext(rate ? { sampleRate: rate } : undefined);
  try {
    const buffer = await ctx.decodeAudioData(bytes.slice(0));
    return {
      rate: buffer.sampleRate,
      channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i).slice()),
    };
  } catch {
    throw new Error("This is not audio the browser can read.");
  } finally {
    void ctx.close();
  }
};

export const wavFile = (pcm: Pcm, name: string): File => new File([encodeWav(pcm)], name, { type: "audio/wav" });
