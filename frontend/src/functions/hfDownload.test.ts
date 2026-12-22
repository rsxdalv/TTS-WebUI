import { describe, expect, it } from "vitest";
import { downloadingText, formatBytes } from "./hfDownload";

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
