import { describe, expect, it } from "vitest";
import { CONTROLS_WIDTH, WAVE_HEIGHT, timelineIsEmpty } from "./timelineLogic";

describe("timeline", () => {
  it("shows the hint only when there are no tracks", () => {
    expect(timelineIsEmpty([])).toBe(true);
    expect(timelineIsEmpty([{ id: "t1" }])).toBe(false);
  });

  it("keeps sensible sizes", () => {
    expect(WAVE_HEIGHT).toBeGreaterThanOrEqual(60);
    expect(CONTROLS_WIDTH).toBeGreaterThanOrEqual(160);
  });
});
