import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SIZE } from "./Pagination";
import { matchesText } from "./ResultsSummary";
import type { Entry, Result } from "./types";

const result = (total: number, offset: number, shown: number, total_models?: number): Result => ({
  sources: [],
  total,
  total_models,
  offset,
  limit: DEFAULT_PAGE_SIZE,
  items: Array.from({ length: shown }, () => ({}) as Entry),
});

describe("the status line", () => {
  it("has a summary that agrees with the pager", () => {
    expect(matchesText(result(312, 25, 25))).toBe("26–50 of 312 matches");
    expect(matchesText(result(312, 300, 12))).toBe("301–312 of 312 matches");
    expect(matchesText(result(7, 0, 7))).toBe("7 matches");
    expect(matchesText(result(1, 0, 1, 3))).toBe("1 match (3 models)");
    expect(matchesText(result(0, 0, 0, 0))).toBe("0 matches");
  });
});
