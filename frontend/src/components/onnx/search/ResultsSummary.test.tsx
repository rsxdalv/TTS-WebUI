import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SIZE } from "./Pagination";
import { matchesText, ResultsSummary } from "./ResultsSummary";
import type { Entry, Result } from "./types";

const result = (total: number, total_models?: number): Result => ({
  sources: [],
  total,
  total_models,
  offset: 0,
  limit: DEFAULT_PAGE_SIZE,
  items: [] as Entry[],
});

describe("the status line", () => {
  it("counts models, and their variants when rows are stacked", () => {
    expect(matchesText(result(405, 973))).toBe("405 models (973 variants)");
    expect(matchesText(result(7, 7))).toBe("7 models");
    expect(matchesText(result(1, 3))).toBe("1 model (3 variants)");
    expect(matchesText(result(0, 0))).toBe("0 models");
  });

  it("shows a source's error but leaves its warning to the info popover", () => {
    const source = { count: 1, fetched_at: "", stale: false };
    const html = renderToStaticMarkup(
      <ResultsSummary
        result={{
          ...result(1),
          sources: [
            { ...source, name: "github", stale: true, last_error: "no network" },
            { ...source, name: "huggingface", warning: "only the most downloaded" },
          ],
        }}
      />
    );
    expect(html).toContain("stale, ");
    expect(html).toContain("no network");
    expect(html).not.toContain("only the most downloaded");
  });
});
