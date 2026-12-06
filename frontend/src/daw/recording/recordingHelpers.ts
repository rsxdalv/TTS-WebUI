// Unit 19 (recording): pure helpers of RecordButton, kept apart so they can be tested without the library.

/** The number for the next "Recording N" track: one past the highest number already used. */
export function nextRecordingNumber(trackNames: readonly string[]): number {
  let max = 0;
  for (const name of trackNames) {
    const m = /^Recording (\d+)$/.exec(name.trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

/** m:ss.t for an elapsed time in seconds. */
export function formatElapsed(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const whole = Math.floor(s);
  const tenth = Math.floor((s - whole) * 10);
  const m = Math.floor(whole / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return `${m}:${rest}.${tenth}`;
}

/** A sentence for what getUserMedia (or the recorder) threw. */
export function describeMicError(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err ?? "");
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "The microphone is blocked. Allow it in the browser's site settings for this page, then try again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "No microphone was found. Connect one and try again.";
    case "NotReadableError":
    case "TrackStartError":
      return "The microphone could not be opened. Another app may be using it.";
    case "SecurityError":
      return "The browser only gives the microphone to a secure page (localhost or https).";
    default:
      return message ? `Recording failed: ${message}` : "Recording failed.";
  }
}

/** The part of an AudioBuffer the encoder reads (a real AudioBuffer fits). */
export interface PcmSource {
  numberOfChannels: number;
  length: number;
  sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

/** A 16-bit PCM WAV of the whole buffer, channels interleaved. */
export function audioBufferToWav(buffer: PcmSource): Blob {
  const channels = Math.max(1, buffer.numberOfChannels);
  const frames = buffer.length;
  const dataBytes = frames * channels * 2;
  const out = new DataView(new ArrayBuffer(44 + dataBytes));
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  out.setUint32(4, 36 + dataBytes, true);
  text(8, "WAVE");
  text(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true); // PCM
  out.setUint16(22, channels, true);
  out.setUint32(24, buffer.sampleRate, true);
  out.setUint32(28, buffer.sampleRate * channels * 2, true);
  out.setUint16(32, channels * 2, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, dataBytes, true);
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const x = Math.max(-1, Math.min(1, data[c][i]));
      out.setInt16(at, x < 0 ? Math.round(x * 0x8000) : Math.round(x * 0x7fff), true);
      at += 2;
    }
  }
  return new Blob([out.buffer], { type: "audio/wav" });
}
