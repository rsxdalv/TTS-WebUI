import { describe, expect, it } from "vitest";
import { audioBufferToWav, describeMicError, formatElapsed, nextRecordingNumber } from "./recordingHelpers";

describe("nextRecordingNumber", () => {
  it("starts at 1 and goes one past the highest", () => {
    expect(nextRecordingNumber([])).toBe(1);
    expect(nextRecordingNumber(["Clip 1", "Recording 2", "Recording 7", "Recording x"])).toBe(8);
  });
});

describe("formatElapsed", () => {
  it("formats minutes, seconds and tenths", () => {
    expect(formatElapsed(0)).toBe("0:00.0");
    expect(formatElapsed(65.34)).toBe("1:05.3");
    expect(formatElapsed(NaN)).toBe("0:00.0");
  });
});

describe("describeMicError", () => {
  it("names the blocked, missing and busy microphone", () => {
    expect(describeMicError(Object.assign(new Error("x"), { name: "NotAllowedError" }))).toMatch(/blocked/);
    expect(describeMicError(Object.assign(new Error("x"), { name: "NotFoundError" }))).toMatch(/No microphone/);
    expect(describeMicError(Object.assign(new Error("x"), { name: "NotReadableError" }))).toMatch(/Another app/);
    expect(describeMicError(new Error("boom"))).toBe("Recording failed: boom");
  });
});

describe("audioBufferToWav", () => {
  it("writes a 16-bit PCM header and clamped interleaved samples", async () => {
    const left = Float32Array.from([0, 1, -1, 2]);
    const right = Float32Array.from([0.5, 0, 0, -2]);
    const wav = audioBufferToWav({
      numberOfChannels: 2,
      length: 4,
      sampleRate: 48000,
      getChannelData: (c) => (c === 0 ? left : right),
    });
    const view = new DataView(await wav.arrayBuffer());
    expect(wav.size).toBe(44 + 4 * 2 * 2);
    expect(String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))).toBe("RIFF");
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(48000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true)).toBe(16);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(16384);
    expect(view.getInt16(48, true)).toBe(32767);
    expect(view.getInt16(52, true)).toBe(-32768);
    expect(view.getInt16(56, true)).toBe(32767);
    expect(view.getInt16(58, true)).toBe(-32768);
  });
});
