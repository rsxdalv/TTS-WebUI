import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadingText, formatBytes, rateMeter, watchDownloads, type HfFile } from "./hfDownload";

describe("downloadingText", () => {
  it("is empty when nothing is downloading", () => {
    expect(downloadingText(null)).toBe("");
    expect(downloadingText({ downloading: false, bytes: 0, files: [] })).toBe("");
  });
  it("names one repo and the bytes so far", () => {
    const t = downloadingText({ downloading: true, bytes: 3 * 1024 * 1024, files: [{ repo: "org/model", bytes: 3 * 1024 * 1024, modified: 1 }] });
    expect(t).toContain("Downloading org/model (3.0 MiB so far)");
  });
  it("counts models when several repos download", () => {
    const f = (repo: string) => ({ repo, bytes: 1, modified: 1 });
    expect(downloadingText({ downloading: true, bytes: 2, files: [f("a/b"), f("c/d"), f("c/d")] })).toContain("Downloading 2 models");
  });
});

describe("formatBytes", () => {
  it("scales units", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KiB");
    expect(formatBytes(5 * 1024 ** 3)).toBe("5.0 GiB");
  });
});

describe("watchDownloads", () => {
  afterEach(() => vi.useRealTimers());
  const answer = { downloading: false, bytes: 0, files: [] };

  it("asks nothing for a run that is over at once", async () => {
    vi.useFakeTimers();
    const read = vi.fn(async () => answer);
    watchDownloads(read, () => {})();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(read).not.toHaveBeenCalled();
  });

  it("reads until stopped, keeps the last answer on a failure, and reports nothing after the stop", async () => {
    vi.useFakeTimers();
    let n = 0;
    const read = vi.fn(async () => {
      if (++n === 2) throw new Error("offline");
      return answer;
    });
    const seen = vi.fn();
    const stop = watchDownloads(read, seen, 2000);
    await vi.advanceTimersByTimeAsync(4100);
    expect(read).toHaveBeenCalledTimes(3); // 0.8 s, 2 s, 4 s
    expect(seen).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(read).toHaveBeenCalledTimes(3);
  });
});

const file = (id: string, bytes: number, more: Partial<HfFile> = {}): HfFile => ({ repo: "org/model", bytes, modified: 1, id, exact: true, ...more });
const listing = (...files: HfFile[]) => ({ downloading: true, bytes: files.reduce((n, f) => n + f.bytes, 0), files });
const MiB = 1024 * 1024;

describe("rateMeter", () => {
  it("has no speed from one read, then bytes per second", () => {
    const rate = rateMeter();
    expect(rate(listing(file("a", MiB)), 1000)).toBeNull();
    expect(rate(listing(file("a", 5 * MiB)), 3000)).toBe(2 * MiB);
    expect(rate(listing(file("a", 5 * MiB)), 5000)).toBe(MiB); // over the whole window
  });
  it("does not count a new file's bytes as received in one step, nor a finished one's as lost", () => {
    const rate = rateMeter();
    rate(listing(file("a", MiB), file("b", MiB)), 0);
    expect(rate(listing(file("b", 3 * MiB), file("c", 900 * MiB)), 2000)).toBe(MiB);
  });
  it("forgets reads older than the window, and ignores sizes that are not exact", () => {
    const rate = rateMeter();
    rate(listing(file("a", 0)), 0);
    expect(rate(listing(file("a", MiB)), 60_000)).toBeNull();
    const rough = rateMeter();
    rough(listing(file("a", MiB, { exact: false })), 0);
    expect(rough(listing(file("a", 500 * MiB, { exact: false })), 2000)).toBeNull();
  });
});

describe("downloadingText with a speed and a total", () => {
  it("shows the speed once there is one", () => {
    expect(downloadingText({ ...listing(file("a", 3 * MiB)), rate: 2 * MiB })).toContain("(3.0 MiB so far, 2.0 MiB/s)");
  });
  it("shows a percentage of the current file", () => {
    expect(downloadingText(listing(file("a", MiB, { total: 4 * MiB })))).toContain("(current file: 1.0 MiB of 4.0 MiB, 25%)");
  });
  it("sums the files in progress", () => {
    const t = downloadingText(listing(file("a", MiB, { total: 2 * MiB }), file("b", MiB, { total: 6 * MiB })));
    expect(t).toContain("(2 files in progress: 2.0 MiB of 8.0 MiB, 25%)");
  });
  it("keeps to the bytes so far when a total is missing or is smaller than what arrived", () => {
    expect(downloadingText(listing(file("a", MiB, { total: 2 * MiB }), file("b", MiB)))).toContain("(2.0 MiB so far)");
    expect(downloadingText(listing(file("a", 3 * MiB, { total: MiB })))).toContain("(3.0 MiB so far)");
  });
});

describe("watchDownloads' speed", () => {
  afterEach(() => vi.useRealTimers());
  it("adds it from the second read on", async () => {
    vi.useFakeTimers();
    let bytes = 0;
    const seen: (number | undefined)[] = [];
    const stop = watchDownloads(async () => listing(file("a", (bytes += 2 * MiB))), (d) => seen.push(d.rate), 2000);
    await vi.advanceTimersByTimeAsync(4100);
    stop();
    expect(seen[0]).toBeUndefined();
    expect(seen[1]).toBeGreaterThan(MiB);
    expect(seen[2]).toBeGreaterThan(MiB / 2);
  });
});
