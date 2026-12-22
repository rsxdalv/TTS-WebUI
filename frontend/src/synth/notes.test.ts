import { describe, expect, it } from "vitest";
import { finishPcm, midiOf, parseScore } from "./notes";

describe("note text", () => {
  it("names pitches", () => {
    expect([midiOf("C4"), midiOf("A4"), midiOf("F#3"), midiOf("Bb2"), midiOf("c-1")]).toEqual([60, 69, 54, 46, 0]);
  });
  it("places notes, chords and rests in time", () => {
    expect(parseScore("C4 r:0.5 | E4+G4:2", 120)).toEqual({
      notes: [
        { midi: 60, start: 0, length: 0.5 },
        { midi: 64, start: 0.75, length: 1 },
        { midi: 67, start: 0.75, length: 1 },
      ],
      duration: 1.75,
    });
  });
  it("says what is wrong", () => {
    expect(() => parseScore("H4", 120)).toThrow(/not a note/);
    expect(() => parseScore("C4:0", 120)).toThrow(/length/);
    expect(() => parseScore("r", 120)).toThrow(/at least one/);
    expect(() => parseScore("C4", 5)).toThrow(/tempo/);
    expect(() => parseScore("C4:64 ".repeat(20), 120)).toThrow(/at most/);
  });
});

describe("finishing a render", () => {
  it("cuts the silent tail and keeps the peak under full scale", () => {
    const data = new Float32Array(1000);
    data[10] = 2;
    const { channels } = finishPcm({ rate: 100, channels: [data] });
    expect(channels[0].length).toBe(20);
    expect(channels[0][10]).toBeCloseTo(0.89);
  });
  it("turns a quiet render up only when asked", () => {
    const data = new Float32Array(100);
    data[1] = 0.1;
    expect(finishPcm({ rate: 100, channels: [data] }).channels[0][1]).toBeCloseTo(0.1);
    expect(finishPcm({ rate: 100, channels: [data] }, true).channels[0][1]).toBeCloseTo(0.89);
  });
  it("refuses silence", () => {
    expect(() => finishPcm({ rate: 100, channels: [new Float32Array(10)] })).toThrow(/silent/);
  });
});
