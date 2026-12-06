import { describe, expect, it } from "vitest";
import WaveformData from "./index.js";
import { PEAKS_HEADER_BYTES, writePeaksHeader, type PeaksHeader } from "./format.js";

/** A DWP1 buffer from per-point [min, max] pairs, point-major, channel after channel. */
function buffer(h: PeaksHeader, pairs: number[]): ArrayBuffer {
  const width = h.bits / 8;
  const buf = new ArrayBuffer(PEAKS_HEADER_BYTES + pairs.length * width);
  const view = new DataView(buf);
  writePeaksHeader(view, h);
  pairs.forEach((v, i) => {
    const o = PEAKS_HEADER_BYTES + i * width;
    if (h.bits === 8) view.setInt8(o, v);
    else view.setInt16(o, v, true);
  });
  return buf;
}

const mono8: PeaksHeader = { sample_rate: 1000, scale: 10, length: 4, channels: 1, bits: 8 };
// points: (-1,2) (-5,3) (0,9) (-7,1)
const mono8Pairs = [-1, 2, -5, 3, 0, 9, -7, 1];

describe("WaveformData.create", () => {
  it("reads the binary format, 8 bits", () => {
    const w = WaveformData.create(buffer(mono8, mono8Pairs));
    expect(w.bits).toBe(8);
    expect(w.channels).toBe(1);
    expect(w.length).toBe(4);
    expect(w.scale).toBe(10);
    expect(w.sample_rate).toBe(1000);
    expect(w.duration).toBeCloseTo(0.04);
    expect(w.channel(0).min_array()).toEqual([-1, -5, 0, -7]);
    expect(w.channel(0).max_array()).toEqual([2, 3, 9, 1]);
  });

  it("reads 16 bits and keeps the channels apart", () => {
    const h: PeaksHeader = { sample_rate: 48000, scale: 256, length: 2, channels: 2, bits: 16 };
    // point 0: ch0 (-300, 400), ch1 (-10, 20); point 1: ch0 (-32767, 32767), ch1 (0, 5)
    const w = WaveformData.create(buffer(h, [-300, 400, -10, 20, -32767, 32767, 0, 5]));
    expect(w.bits).toBe(16);
    expect(w.channels).toBe(2);
    expect(w.channel(0).min_array()).toEqual([-300, -32767]);
    expect(w.channel(0).max_array()).toEqual([400, 32767]);
    expect(w.channel(1).min_array()).toEqual([-10, 0]);
    expect(w.channel(1).max_array()).toEqual([20, 5]);
  });

  it("reads the JSON form, as an object and as a string", () => {
    const json = { version: 1 as const, ...mono8, data: mono8Pairs };
    const a = WaveformData.create(json as never);
    const b = WaveformData.create(JSON.stringify(json) as never);
    expect(a.channel(0).max_array()).toEqual([2, 3, 9, 1]);
    expect(b.channel(0).min_array()).toEqual([-1, -5, 0, -7]);
  });

  it("reads a view on a larger buffer", () => {
    const src = new Uint8Array(buffer(mono8, mono8Pairs));
    const padded = new Uint8Array(src.length + 7);
    padded.set(src, 3);
    const w = WaveformData.create(padded.subarray(3, 3 + src.length) as never);
    expect(w.channel(0).max_array()).toEqual([2, 3, 9, 1]);
  });

  it("refuses bad input", () => {
    expect(() => WaveformData.create(new ArrayBuffer(10))).toThrow();
    expect(() => WaveformData.create(buffer(mono8, mono8Pairs).slice(0, 30))).toThrow(/shorter/);
    expect(() => WaveformData.create({ ...mono8, version: 2, data: [] } as never)).toThrow(/version/);
    expect(() => WaveformData.create({ ...mono8, data: [1, 2] } as never)).toThrow(/less data/);
    expect(() => WaveformData.create(42 as never)).toThrow();
  });

  it("refuses a channel that does not exist", () => {
    const w = WaveformData.create(buffer(mono8, mono8Pairs));
    expect(() => w.channel(1)).toThrow(RangeError);
    expect(() => w.channel(-1)).toThrow(RangeError);
  });
});

describe("slice", () => {
  const w = () => WaveformData.create(buffer(mono8, mono8Pairs));

  it("cuts points by index", () => {
    const s = w().slice({ startIndex: 1, endIndex: 3 });
    expect(s.length).toBe(2);
    expect(s.channel(0).min_array()).toEqual([-5, 0]);
    expect(s.channel(0).max_array()).toEqual([3, 9]);
    expect(s.duration).toBeCloseTo(0.02);
    expect(s.scale).toBe(10);
  });

  it("cuts by time and does not change the original", () => {
    const orig = w();
    // 10 samples per point at 1000 Hz = 0.01 s per point: [0.01, 0.03) = points 1 and 2
    const s = orig.slice({ startTime: 0.01, endTime: 0.03 });
    expect(s.channel(0).max_array()).toEqual([3, 9]);
    expect(orig.length).toBe(4);
    expect(orig.channel(0).max_array()).toEqual([2, 3, 9, 1]);
  });

  it("clamps the limits and allows an empty result", () => {
    expect(w().slice({ startIndex: -3, endIndex: 99 }).length).toBe(4);
    const empty = w().slice({ startIndex: 9, endIndex: 12 });
    expect(empty.length).toBe(0);
    expect(empty.channel(0).min_array()).toEqual([]);
    expect(w().slice({ startIndex: 3, endIndex: 1 }).length).toBe(0);
  });

  it("slices a slice", () => {
    const s = w().slice({ startIndex: 1, endIndex: 4 }).slice({ startIndex: 1, endIndex: 2 });
    expect(s.channel(0).max_array()).toEqual([9]);
  });

  it("needs limits", () => {
    expect(() => w().slice({})).toThrow();
  });
});

describe("resample", () => {
  const w = () => WaveformData.create(buffer(mono8, mono8Pairs));

  it("merges points into a coarser scale, keeping the extremes", () => {
    const r = w().resample({ scale: 20 });
    expect(r.scale).toBe(20);
    expect(r.length).toBe(2);
    expect(r.channel(0).min_array()).toEqual([-5, -7]);
    expect(r.channel(0).max_array()).toEqual([3, 9]);
    expect(r.duration).toBeCloseTo(w().duration);
  });

  it("gives one point for the whole data at a huge scale", () => {
    const r = w().resample({ scale: 1000 });
    expect(r.length).toBe(1);
    expect(r.channel(0).min_array()).toEqual([-7]);
    expect(r.channel(0).max_array()).toEqual([9]);
  });

  it("handles a scale that is not a multiple, without losing a peak", () => {
    const r = w().resample({ scale: 15 });
    // 40 samples: ceil(40 / 15) = 3 points; point 1 covers samples 15..30 = old points 1..2
    expect(r.length).toBe(3);
    expect(r.channel(0).max_array()).toEqual([3, 9, 1]);
    expect(Math.max(...r.channel(0).max_array())).toBe(9);
  });

  it("resamples by width", () => {
    const r = w().resample({ width: 2 });
    expect(r.scale).toBe(20);
    expect(r.length).toBe(2);
  });

  it("returns the same data at the same scale and refuses a finer one", () => {
    const orig = w();
    expect(orig.resample({ scale: 10 }).channel(0).max_array()).toEqual([2, 3, 9, 1]);
    expect(() => orig.resample({ scale: 5 })).toThrow(/finer/);
    expect(() => orig.resample({})).toThrow();
  });

  it("keeps channels and bits", () => {
    const h: PeaksHeader = { sample_rate: 48000, scale: 2, length: 4, channels: 2, bits: 16 };
    // ch0 maxes 100, 200, 50, 10; ch1 maxes 1, 2, 3, 4
    const w2 = WaveformData.create(
      buffer(h, [-1, 100, -1, 1, -2, 200, -2, 2, -3, 50, -3, 3, -4, 10, -4, 4]),
    );
    const r = w2.resample({ scale: 4 });
    expect(r.bits).toBe(16);
    expect(r.channels).toBe(2);
    expect(r.channel(0).max_array()).toEqual([200, 50]);
    expect(r.channel(1).max_array()).toEqual([2, 4]);
  });

  it("slice then resample, as the library does for a clip", () => {
    const r = w().slice({ startIndex: 0, endIndex: 4 }).resample({ scale: 20 });
    expect(r.length).toBe(2);
    expect(r.channel(0).max_array()).toEqual([3, 9]);
  });
});
