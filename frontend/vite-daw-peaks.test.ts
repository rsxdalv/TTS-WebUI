import { describe, expect, it } from "vitest";
import {
  PEAKS_REGION_END,
  PEAKS_REGION_START,
  assertNoLgplCode,
  dawPeaksSwap,
  findLgplCode,
  swapPeaksRegion,
} from "./vite-daw-peaks.mjs";

// A synthetic stand-in with the same markers. Nothing here is library text.
const make = (body = "const REPLACED = 1;\n") =>
  [
    "// src/hooks/useAnimationFrameLoop.ts",
    "const before = 1;",
    PEAKS_REGION_END,
    "// (hook header)",
    PEAKS_REGION_START,
    body,
    PEAKS_REGION_END,
    "const after = 2;",
    "",
  ].join("\n");

const PATH = "C:\\app\\src\\daw\\peaks\\peaksWorker.ts";

describe("swapPeaksRegion", () => {
  it("replaces the region and keeps what is around it", () => {
    const out = swapPeaksRegion(make("const REPLACED = 1;\nfunction generateWaveformData() {}\n"), PATH);
    expect(out).toContain("const before = 1;");
    expect(out).toContain("const after = 2;");
    expect(out).toContain('import { createPeaksWorker } from "C:/app/src/daw/peaks/peaksWorker.ts";');
    expect(out).not.toContain("REPLACED");
    expect(out).not.toContain("generateWaveformData");
    // The hook header before the region and the end marker after it both stay.
    expect(out.split(PEAKS_REGION_END).length - 1).toBe(2);
  });

  it("throws when the start marker is missing", () => {
    expect(() => swapPeaksRegion(make().replace(PEAKS_REGION_START, "// other"), PATH)).toThrow(/exactly once, found 0/);
  });

  it("throws when the start marker appears twice", () => {
    expect(() => swapPeaksRegion(make() + PEAKS_REGION_START + "\n", PATH)).toThrow(/exactly once, found 2/);
  });

  it("throws when the end marker after the region is missing", () => {
    const code = make();
    const last = code.lastIndexOf(PEAKS_REGION_END);
    const cut = code.slice(0, last) + "// gone" + code.slice(last + PEAKS_REGION_END.length);
    expect(() => swapPeaksRegion(cut, PATH)).toThrow(/twice/);
  });

  it("throws when the end markers are in the wrong order", () => {
    const code = ["a", PEAKS_REGION_START, "b", PEAKS_REGION_END, PEAKS_REGION_END, "c"].join("\n");
    expect(() => swapPeaksRegion(code, PATH)).toThrow(/once before and once after/);
  });

  it("ignores a marker that is only part of a longer line", () => {
    expect(() => swapPeaksRegion(make().replace(PEAKS_REGION_START, PEAKS_REGION_START + " (moved)"), PATH)).toThrow(
      /exactly once, found 0/,
    );
  });

  it("works with CRLF line ends", () => {
    const out = swapPeaksRegion(make().replace(/\n/g, "\r\n"), PATH);
    expect(out).toContain("createPeaksWorker");
    expect(out).toContain("const after = 2;");
  });
});

describe("dawPeaksSwap", () => {
  const run = (code: string, id: string) =>
    (dawPeaksSwap().transform as (this: unknown, code: string, id: string) => unknown).call({}, code, id) as
      | { code: string }
      | null;

  it("rewrites the library entry, also with a query", () => {
    const id = "C:/app/frontend/node_modules/@waveform-playlist/browser/dist/index.mjs";
    expect(run(make(), id)?.code).toContain("createPeaksWorker");
    expect(run(make(), id + "?v=abc123")?.code).toContain("createPeaksWorker");
    expect(run(make(), id.replace(/\//g, "\\"))?.code).toContain("createPeaksWorker");
  });

  it("leaves other modules alone", () => {
    expect(run(make(), "C:/app/frontend/src/main.tsx")).toBeNull();
    expect(run(make(), "C:/app/frontend/node_modules/@waveform-playlist/browser/dist/tone.mjs")).toBeNull();
  });

  it("throws on the library entry when the markers are gone", () => {
    expect(() => run("const x = 1;", "/n/@waveform-playlist/browser/dist/index.mjs")).toThrow(/DAW peaks swap/);
  });
});

describe("assertNoLgplCode", () => {
  it("passes a clean bundle", () => {
    expect(() => assertNoLgplCode("import WaveformData from 'waveform-data'; // MIT reader")).not.toThrow();
    expect(findLgplCode("anything else")).toEqual([]);
  });

  it("names every fingerprint it finds", () => {
    const text = "x calculateWaveformDataLength(); generateWaveformData(); see waveform-data.js; GNU Lesser General Public License";
    expect(findLgplCode(text)).toEqual([
      "waveform-data.js",
      "calculateWaveformDataLength",
      "generateWaveformData",
      "GNU Lesser General Public License",
    ]);
    expect(() => assertNoLgplCode(text, "out/assets/daw.js")).toThrow(/out\/assets\/daw\.js still holds LGPL-derived code/);
  });
});
