import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SIZE, Pagination } from "./Pagination";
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

const pager = (page: number, total: number, pageSize = DEFAULT_PAGE_SIZE) =>
  renderToStaticMarkup(<Pagination page={page} pageSize={pageSize} total={total} onPage={() => {}} onPageSize={() => {}} />);

describe("searcher pagination", () => {
  it("asks for 25 rows and offers up to 100", () => {
    expect(DEFAULT_PAGE_SIZE).toBe(25);
    const sizes = [...pager(0, 312).matchAll(/<option value="(\d+)"/g)].map((m) => m[1]);
    expect(sizes).toEqual(["25", "50", "100"]);
  });

  it("says where you are and stops at both ends", () => {
    expect(pager(0, 312).replace(/<!-- -->/g, "")).toContain("Page 1 of 13");
    expect(pager(0, 312).match(/disabled=""/g)).toHaveLength(1);
    expect(pager(12, 312).replace(/<!-- -->/g, "")).toContain("Page 13 of 13");
    expect(pager(12, 312).match(/disabled=""/g)).toHaveLength(1);
    expect(pager(5, 312)).not.toContain('disabled=""');
  });

  it("is not drawn when everything fits the smallest page", () => {
    expect(pager(0, 25)).toBe("");
    expect(pager(0, 60, 100)).not.toBe("");
  });

  it("has a summary that agrees with the pager", () => {
    expect(matchesText(result(312, 25, 25))).toBe("26–50 of 312 matches");
    expect(matchesText(result(312, 300, 12))).toBe("301–312 of 312 matches");
    expect(matchesText(result(7, 0, 7))).toBe("7 matches");
    expect(matchesText(result(1, 0, 1, 3))).toBe("1 match (3 models)");
    expect(matchesText(result(0, 0, 0, 0))).toBe("0 matches");
  });
});
