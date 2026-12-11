import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SIZE, Pagination } from "./Pagination";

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
});
