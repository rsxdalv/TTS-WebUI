import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { nextSort, SortHeader } from "./SortHeader";

const head = (sort: string, column?: string) =>
  renderToStaticMarkup(
    <table>
      <thead>
        <tr>
          <SortHeader sort={sort} onSort={() => {}} column={column}>
            Size
          </SortHeader>
        </tr>
      </thead>
    </table>
  );

describe("searcher sortable headers", () => {
  it("starts with the useful order and flips on the next click", () => {
    expect(nextSort("name", "downloads")).toBe("name");
    expect(nextSort("name", "name")).toBe("-name");
    expect(nextSort("name", "-name")).toBe("name");
    expect(nextSort("size", "size")).toBe("-size");
    expect(nextSort("downloads", "name")).toBe("downloads");
    expect(nextSort("downloads", "downloads")).toBe("-downloads");
    expect(nextSort("updated", "downloads")).toBe("updated");
  });

  it("says which way the sorted column runs", () => {
    expect(head("size", "size")).toContain('aria-sort="ascending"');
    expect(head("-size", "size")).toContain('aria-sort="descending"');
    expect(head("downloads", "downloads")).toContain('aria-sort="descending"');
    expect(head("name", "size")).not.toContain("aria-sort");
  });

  it("is plain text for a column that cannot be sorted", () => {
    expect(head("name")).not.toContain("<button");
  });
});
