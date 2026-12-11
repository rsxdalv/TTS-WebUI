import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TaskFilter } from "./TaskFilter";
import type { FilterProps } from "./types";

const bar = (task: string, showCounts: boolean) =>
  renderToStaticMarkup(
    <TaskFilter
      {...({ filters: { task }, update: () => {}, facets: { tasks: { stt: 212, tts: 88 } }, showCounts } as unknown as FilterProps)}
    />,
  );

describe("task filter", () => {
  it("draws a chip per task and presses the selected one", () => {
    const html = bar("tts", false);
    expect(html.match(/<button/g)).toHaveLength(3);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain('title="STT: Speech to text"');
    expect(html).not.toContain("212");
  });

  it("shows counts when asked", () => {
    expect(bar("", true)).toContain("212");
  });
});
