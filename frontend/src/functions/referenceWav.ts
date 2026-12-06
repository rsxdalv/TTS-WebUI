/**
 * A reference clip for voice cloning, as the audio.cpp server wants it: a mono
 * 16-bit WAV (the server takes at most 5 MiB inline). The browser decodes whatever
 * the person picked (wav, mp3, flac, ogg, m4a), the clip is cut to maxSeconds and
 * resampled to one channel at `rate`, so it stays around 1.4 MB for 30 s.
 */

/** A mono 16-bit PCM WAV of the samples (-1..1). */
export const encodeWav = (samples: Float32Array, rate: number): Uint8Array => {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i);
  };
  text(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return out;
};

/** Base64 of bytes, in chunks (a spread of 1.4 MB overflows the call stack). */
export const toBase64 = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
};

export type ReferenceClip = { base64: string; seconds: number; cut: boolean };

/** Decodes an audio file and returns it as a base64 mono WAV of at most maxSeconds. */
export const referenceClip = async (
  file: File,
  maxSeconds = 30,
  rate = 24000
): Promise<ReferenceClip> => {
  const ctx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error(`${file.name} is not audio this browser can read`);
  } finally {
    void ctx.close();
  }
  const seconds = Math.min(decoded.duration, maxSeconds);
  const off = new OfflineAudioContext(1, Math.max(1, Math.round(seconds * rate)), rate);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return {
    base64: toBase64(encodeWav(rendered.getChannelData(0), rate)),
    seconds,
    cut: decoded.duration > maxSeconds,
  };
};
