import { describe, expect, it } from "vitest";
import { encodeWavPcm16, MAX_INPUT_WAV_BYTES, parseWav, planInput, wavSize } from "./audioInput";

const f32 = (n: number, v = 0.5) => new Float32Array(n).fill(v);

describe("encodeWavPcm16 and parseWav", () => {
  it("writes a stereo header that reads back the same", () => {
    const wav = encodeWavPcm16([f32(100), f32(100, -0.5)], 44100);
    expect(wav.length).toBe(wavSize(100 / 44100, 44100, 2));
    const info = parseWav(wav);
    expect(info).toMatchObject({ channels: 2, rate: 44100, bits: 16, format: 1, dataBytes: 400, pcm16: true });
    expect(info!.seconds).toBeCloseTo(100 / 44100, 9);
  });

  it("interleaves the channels and scales to 16 bits", () => {
    const wav = encodeWavPcm16([new Float32Array([1, 0]), new Float32Array([-1, 0.5])], 8000);
    const v = new DataView(wav.buffer);
    expect(v.getInt16(44, true)).toBe(0x7fff); // left, frame 0
    expect(v.getInt16(46, true)).toBe(-0x8000); // right, frame 0
    expect(v.getInt16(48, true)).toBe(0); // left, frame 1
    expect(v.getInt16(50, true)).toBe(Math.trunc(0.5 * 0x7fff)); // right, frame 1
  });

  it("clips values outside -1..1 instead of wrapping", () => {
    const wav = encodeWavPcm16([new Float32Array([3, -3])], 8000);
    const v = new DataView(wav.buffer);
    expect(v.getInt16(44, true)).toBe(0x7fff);
    expect(v.getInt16(46, true)).toBe(-0x8000);
  });

  it("skips a chunk it does not know and pads odd sizes", () => {
    const base = encodeWavPcm16([f32(10)], 16000);
    // RIFF header (12) + fmt chunk (24), then a 3-byte LIST chunk padded to 4, then data
    const withList = new Uint8Array(base.length + 8 + 4);
    withList.set(base.subarray(0, 36), 0);
    withList.set([0x4c, 0x49, 0x53, 0x54, 3, 0, 0, 0, 1, 2, 3, 0], 36);
    withList.set(base.subarray(36), 48);
    const info = parseWav(withList);
    expect(info).toMatchObject({ channels: 1, rate: 16000, dataBytes: 20 });
  });

  it("takes what is left when a streamed WAV says 0 for the data size", () => {
    const wav = encodeWavPcm16([f32(10)], 16000);
    new DataView(wav.buffer).setUint32(40, 0, true);
    expect(parseWav(wav)!.dataBytes).toBe(20);
  });

  it("knows float and 24-bit WAVs are not 16-bit PCM", () => {
    const wav = encodeWavPcm16([f32(4)], 16000);
    const v = new DataView(wav.buffer);
    v.setUint16(20, 3, true); // float
    v.setUint16(34, 32, true);
    expect(parseWav(wav)).toMatchObject({ format: 3, bits: 32, pcm16: false });
  });

  it("returns null for what is not a WAV", () => {
    expect(parseWav(new Uint8Array(0))).toBeNull();
    expect(parseWav(new TextEncoder().encode("ID3 not a wave file at all"))).toBeNull();
    expect(parseWav(encodeWavPcm16([f32(4)], 8000).subarray(0, 30))).toBeNull(); // no data chunk
  });
});

describe("planInput", () => {
  it("keeps a short stereo file whole", () => {
    expect(planInput(60, 2, 44100)).toEqual({ channels: 2, seconds: 60, cut: false });
  });

  it("never sends more than two channels", () => {
    expect(planInput(1, 6, 48000).channels).toBe(2);
  });

  it("cuts the end of a long file instead of dropping a channel", () => {
    const p = planInput(600, 2, 44100);
    expect(p.cut).toBe(true);
    expect(p.channels).toBe(2);
    expect(wavSize(p.seconds, 44100, 2)).toBeLessThanOrEqual(MAX_INPUT_WAV_BYTES);
    expect(p.seconds).toBeGreaterThan(170); // about 3 minutes of 44.1 kHz stereo fit in 32 MiB
    expect(p.seconds).toBeLessThan(200);
  });

  it("fits a bigger mono file longer than a stereo one", () => {
    expect(planInput(600, 1, 44100).seconds).toBeGreaterThan(planInput(600, 2, 44100).seconds);
  });

  it("respects a smaller cap", () => {
    const p = planInput(100, 1, 16000, 64000);
    expect(p.cut).toBe(true);
    expect(wavSize(p.seconds, 16000, 1)).toBeLessThanOrEqual(64000);
  });
});
