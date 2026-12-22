import { describe, expect, it } from "vitest";
import { formatDay, formatMonth } from "./date";

describe("catalog dates", () => {
  it("formats month and day in UTC", () => {
    expect(formatMonth("2025-03-14T10:00:00Z")).toBe("Mar 2025");
    expect(formatMonth("2024-12-31T23:30:00Z")).toBe("Dec 2024");
    expect(formatDay("2025-03-14T10:00:00Z")).toBe("2025-03-14");
  });

  it("is empty when the date is not known", () => {
    for (const unknown of [undefined, "", "nonsense", "0001-01-01T00:00:00Z"]) {
      expect(formatMonth(unknown)).toBe("");
      expect(formatDay(unknown)).toBe("");
    }
  });
});
