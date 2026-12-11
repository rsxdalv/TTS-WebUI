import { describe, expect, it } from "vitest";
import { taskName } from "./labels";

describe("taskName", () => {
  it("spells out a task code", () => {
    expect(taskName("tts")).toBe("Text to speech");
    expect(taskName("kws")).toBe("Keyword spotting");
  });

  it("keeps a code it does not know", () => {
    expect(taskName("something-new")).toBe("something-new");
  });
});
