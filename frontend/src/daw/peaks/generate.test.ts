import { describe, expect, it } from "vitest";
import { PEAKS_HEADER_BYTES, readPeaksHeader } from "../../../vendor/waveform-data-mit/format.js";
import { generatePeaks } from "./generate";
import type { PeaksJob } from "./peaksWorker";

const floats = (...v: number[]) => new Float32Array(v).buffer as ArrayBuffer;

function job(over: Partial<PeaksJob> & { channels: ArrayBuffer[] }): PeaksJob {
  const first = new Float32Array(over.channels[0]);
  return { id: "j", length: first.length, sampleRate: 48000, scale: 2, bits: 16, splitChannels: false, ...over };
}

function body16(buf: ArrayBuffer): number[] {
  const v = new DataView(buf);
  const out: number[] = [];
  for (let at = PEAKS_HEADER_BYTES; at < buf.byteLength; at += 2) out.push(v.getInt16(at, true));
  return out;
}

describe("generatePeaks", () => {
  it("writes the header and one min/max pair per window", () => {
    const buf = generatePeaks(job({ channels: [floats(0.5, -0.5, 1, 0.25, -1, 0)], scale: 2 }));
    expect(readPeaksHeader(new DataView(buf))).toEqual({ sample_rate: 48000, scale: 2, length: 3, channels: 1, bits: 16 });
    expect(buf.byteLength).toBe(PEAKS_HEADER_BYTES + 3 * 2 * 2);
    expect(body16(buf)).toEqual([-16383, 16384, 8192, 32767, -32767, 0]);
  });

  it("quantises to int8 with full scale 127 and clamps overshoot", () => {
    const buf = generatePeaks(job({ channels: [floats(-2, 2, 0.5, 0)], scale: 2, bits: 8 }));
    expect(readPeaksHeader(new DataView(buf)).bits).toBe(8);
    expect(buf.byteLength).toBe(PEAKS_HEADER_BYTES + 2 * 2);
    const v = new DataView(buf);
    expect([0, 1, 2, 3].map((i) => v.getInt8(PEAKS_HEADER_BYTES + i))).toEqual([-127, 127, 0, 64]);
  });

  it("covers a short last window", () => {
    const buf = generatePeaks(job({ channels: [floats(0, 0, 0, 0, 1)], scale: 4 }));
    expect(readPeaksHeader(new DataView(buf)).length).toBe(2);
    expect(body16(buf)).toEqual([0, 0, 32767, 32767]);
  });

  it("averages the channels into one when not split", () => {
    const buf = generatePeaks(job({ channels: [floats(1, 1), floats(-1, 0)], scale: 2 }));
    expect(readPeaksHeader(new DataView(buf)).channels).toBe(1);
    expect(body16(buf)).toEqual([0, 16384]);
  });

  it("keeps the channels apart when split, point-major", () => {
    const buf = generatePeaks(job({ channels: [floats(1, 1, 0, 0), floats(-1, -1, 0.5, 0.5)], scale: 2, splitChannels: true }));
    expect(readPeaksHeader(new DataView(buf))).toMatchObject({ channels: 2, length: 2 });
    // point 0: ch0 (32767, 32767), ch1 (-32767, -32767); point 1: ch0 (0, 0), ch1 (16384, 16384)
    expect(body16(buf)).toEqual([32767, 32767, -32767, -32767, 0, 0, 16384, 16384]);
  });

  it("limits length to what the buffers hold and handles empty audio", () => {
    expect(readPeaksHeader(new DataView(generatePeaks(job({ channels: [floats(1, 1)], length: 100, scale: 1 })))).length).toBe(2);
    const empty = generatePeaks(job({ channels: [floats()], scale: 8 }));
    expect(empty.byteLength).toBe(PEAKS_HEADER_BYTES);
    expect(readPeaksHeader(new DataView(empty)).length).toBe(0);
  });

  it("keeps a window of NaN silent", () => {
    expect(body16(generatePeaks(job({ channels: [floats(NaN, NaN)], scale: 2 })))).toEqual([0, 0]);
  });

  it("refuses bad jobs", () => {
    const ch = [floats(0, 0)];
    expect(() => generatePeaks(job({ channels: ch, scale: 0 }))).toThrow();
    expect(() => generatePeaks(job({ channels: ch, scale: 1.5 }))).toThrow();
    expect(() => generatePeaks(job({ channels: ch, bits: 12 as 8 }))).toThrow();
    expect(() => generatePeaks(job({ channels: ch, sampleRate: 0 }))).toThrow();
    expect(() => generatePeaks({ ...job({ channels: ch }), channels: [] })).toThrow();
  });
});
