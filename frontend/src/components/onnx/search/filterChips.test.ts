import { describe, expect, it } from "vitest";
import { activeFilters, clearAll } from "./filterChips";
import { initialFilters } from "./filterState";

const all = {
  ...initialFilters,
  q: "whisper",
  task: "stt",
  origin: "huggingface",
  family: "whisper",
  lang: "de",
  license: "mit",
  licenseKnown: true,
  precision: "int8",
  streaming: "offline",
  minMb: "50",
  maxMb: "200",
};

describe("activeFilters", () => {
  it("has no chip as the page opens", () => {
    expect(activeFilters(initialFilters)).toEqual([]);
  });

  it("leaves the order, stacking, live search and Runnable alone", () => {
    const f = { ...initialFilters, sort: "name", stack: false, live: false, runnable: false };
    expect(activeFilters(f)).toEqual([]);
    expect(Object.keys(clearAll())).not.toContain("sort");
    expect(Object.keys(clearAll())).not.toContain("runnable");
  });

  it("names every set filter", () => {
    expect(activeFilters(all).map((c) => c.label)).toEqual([
      "Search: whisper",
      "Task: Speech to text",
      "Source: huggingface",
      "Family: whisper",
      "Language: German",
      "License: MIT",
      "Known license only",
      "Offline",
      "Quantization: int8",
      "Size: 50–200 MB",
    ]);
  });

  it("removes one filter at a time, and all at once", () => {
    for (const chip of activeFilters(all)) {
      const left = activeFilters({ ...all, ...chip.clear }).map((c) => c.key);
      expect(left).not.toContain(chip.key);
      expect(left).toHaveLength(9);
    }
    expect(activeFilters({ ...all, ...clearAll() })).toEqual([]);
  });

  it("writes a size with one bound", () => {
    expect(activeFilters({ ...initialFilters, maxMb: "50" })[0].label).toBe("Size: under 50 MB");
    expect(activeFilters({ ...initialFilters, minMb: "500" })[0].label).toBe("Size: over 500 MB");
  });
});
