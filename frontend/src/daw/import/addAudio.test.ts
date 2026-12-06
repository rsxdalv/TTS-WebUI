import { describe, expect, it } from "vitest";
import { MAX_IMPORT_BYTES, checkImportFile, waitForSource } from "./addAudio";

describe("checkImportFile", () => {
  it("keeps a supported name and drops the extension for the track name", () => {
    expect(checkImportFile("My Song.WAV", "audio/wav", 10)).toEqual({ ok: true, filename: "My Song.WAV", trackName: "My Song" });
  });
  it("strips a path", () => {
    expect(checkImportFile("C:\\music\\a.mp3", "", 10)).toMatchObject({ ok: true, filename: "a.mp3" });
  });
  it("takes the extension from the content type when the name has none", () => {
    expect(checkImportFile("take", "audio/flac", 10)).toMatchObject({ ok: true, filename: "take.flac" });
  });
  it("refuses an unknown type, an empty file and a file over the limit", () => {
    expect(checkImportFile("a.aac", "audio/aac", 10)).toMatchObject({ ok: false });
    expect(checkImportFile("a.wav", "audio/wav", 0)).toMatchObject({ ok: false });
    expect(checkImportFile("a.wav", "audio/wav", MAX_IMPORT_BYTES + 1)).toMatchObject({ ok: false });
  });
});

function fakeSources(initial: Map<string, { status: string; error?: Error }>) {
  let value = { sources: initial };
  const listeners = new Set<(v: typeof value) => void>();
  return {
    set(next: Map<string, { status: string; error?: Error }>) {
      value = { sources: next };
      listeners.forEach((l) => l(value));
    },
    subscribe: (l: (v: typeof value) => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSnapshot: () => value,
  };
}

describe("waitForSource", () => {
  it("resolves when the source becomes loaded", async () => {
    const s = fakeSources(new Map([["u", { status: "pending" }]]));
    const p = waitForSource(s as never, "u", 1000);
    s.set(new Map([["u", { status: "loaded" }]]));
    expect(await p).toEqual({ status: "loaded" });
  });
  it("reports a failure with its message", async () => {
    const s = fakeSources(new Map([["u", { status: "failed", error: new Error("bad data") }]]));
    expect(await waitForSource(s as never, "u", 1000)).toEqual({ status: "failed", error: "bad data" });
  });
  it("gives up as pending after the timeout", async () => {
    const s = fakeSources(new Map());
    expect(await waitForSource(s as never, "u", 5)).toEqual({ status: "pending" });
  });
});
