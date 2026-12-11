import { describe, expect, it } from "vitest";
import { TASK_LABEL, TASK_SHORT, taskChoices, taskName, taskTitle } from "./labels";

describe("taskName", () => {
  it("spells out a task code", () => {
    expect(taskName("tts")).toBe("Text to speech");
    expect(taskName("kws")).toMatch(/^Keyword spotting/);
  });

  it("keeps a code it does not know", () => {
    expect(taskName("something-new")).toBe("something-new");
    expect(taskTitle("something-new")).toBe("something-new");
  });
});

describe("task chips", () => {
  it("has a short name for every task it can explain", () => {
    expect(Object.keys(TASK_SHORT).sort()).toEqual(Object.keys(TASK_LABEL).sort());
  });

  it("offers the counted tasks speech first, unknown ones last", () => {
    expect(taskChoices({ vad: 2, zzz: 1, tts: 5, stt: 3, kws: 0, "": 4 }, "")).toEqual(["stt", "tts", "vad", "zzz"]);
  });

  it("keeps the selected task even when nothing counts it", () => {
    expect(taskChoices({ tts: 5 }, "kws")).toEqual(["tts", "kws"]);
    expect(taskChoices(undefined, "")).toEqual([]);
  });
});
