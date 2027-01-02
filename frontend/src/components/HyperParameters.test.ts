import { describe, expect, it, vi } from "vitest";
import { batchRunner2 } from "./HyperParameters";

type Progress = { current: number; max: number };

const run = async (consume: (p: unknown) => Promise<unknown>) => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  let progress: Progress = { current: 0, max: 0 };
  const seen: number[] = [];
  const setProgress = (next: Progress | ((p: Progress) => Progress)) => {
    progress = typeof next === "function" ? next(progress) : next;
    seen.push(progress.max);
  };
  const done = batchRunner2({ current: false }, consume, [{ text: "a" }, { text: "b" }], setProgress);
  return { done, seen, progress: () => progress };
};

describe("batchRunner2 (max > 0 is 'running' for the page)", () => {
  it("ends at 0 after a good run", async () => {
    const r = await run(async () => {});
    await r.done;
    expect(r.seen[0]).toBe(2);
    expect(r.progress()).toEqual({ current: 0, max: 0 });
  });

  it("ends at 0 when a generation fails", async () => {
    const r = await run(async () => {
      throw new Error("engine said no");
    });
    await expect(r.done).rejects.toThrow("engine said no");
    expect(r.progress()).toEqual({ current: 0, max: 0 });
  });
});
