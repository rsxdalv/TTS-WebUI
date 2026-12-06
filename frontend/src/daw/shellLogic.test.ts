import { describe, expect, it } from "vitest";
import { clampMasterVolume, isEditChange } from "./shellLogic";

describe("isEditChange", () => {
  it("ignores audio arriving, peak recomputing and a take's mute", () => {
    for (const t of ["load", "recompute", "recording"]) expect(isEditChange(t)).toBe(false);
  });
  it("counts edits, mixer moves and undo/redo", () => {
    for (const t of ["add", "remove", "update", "mixer", "history", "reorder", "restore"]) {
      expect(isEditChange(t)).toBe(true);
    }
  });
});

describe("clampMasterVolume", () => {
  it("keeps 0..1.5", () => {
    expect(clampMasterVolume(0)).toBe(0);
    expect(clampMasterVolume(0.7)).toBe(0.7);
    expect(clampMasterVolume(3)).toBe(1.5);
    expect(clampMasterVolume(-2)).toBe(0);
  });
  it("answers 1 for a value that is not a finite number", () => {
    expect(clampMasterVolume(undefined)).toBe(1);
    expect(clampMasterVolume(NaN)).toBe(1);
    expect(clampMasterVolume("2")).toBe(1);
  });
});
