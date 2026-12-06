import { describe, expect, it } from "vitest";
import { encodeWav, toBase64 } from "./referenceWav";

describe("encodeWav", () => {
  it("writes a mono 16-bit WAV header and the samples", () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 0.5]), 24000);
    const v = new DataView(wav.buffer);
    const tag = (at: number) => String.fromCharCode(...wav.subarray(at, at + 4));
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(v.getUint32(4, true)).toBe(wav.length - 8);
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(24000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(8);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 32767, -32768]);
  });

  it("clips what is out of range", () => {
    const v = new DataView(encodeWav(new Float32Array([2, -2]), 8000).buffer);
    expect([v.getInt16(44, true), v.getInt16(46, true)]).toEqual([32767, -32768]);
  });
});

describe("toBase64", () => {
  it("handles a clip longer than one chunk", () => {
    const bytes = new Uint8Array(100000).map((_, i) => i % 251);
    const back = Uint8Array.from(atob(toBase64(bytes)), (c) => c.charCodeAt(0));
    expect(back.length).toBe(bytes.length);
    expect(back[99999]).toBe(bytes[99999]);
  });
});
