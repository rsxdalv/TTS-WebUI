import { describe, expect, it } from "vitest";
import { formatSize, repoFilesText } from "./size";

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

describe("formatSize", () => {
  it("puts a unit on every size", () => {
    expect(formatSize(0)).toBe("0 B");
    expect(formatSize(512)).toBe("512 B");
    expect(formatSize(643854)).toBe("629 KB");
    expect(formatSize(55 * MB)).toBe("55 MB");
    expect(formatSize(6958444)).toBe("6.6 MB");
    expect(formatSize(1.2 * GB)).toBe("1.2 GB");
    expect(formatSize(639387718)).toBe("610 MB");
  });
  it("drops a .0 and moves up a unit instead of showing four digits", () => {
    expect(formatSize(2 * MB)).toBe("2 MB");
    expect(formatSize(1023.8 * KB)).toBe("1 MB");
    expect(formatSize(1023.8 * MB)).toBe("1 GB");
    expect(formatSize(9.97 * GB)).toBe("10 GB");
  });
  it("writes sizes just under a gigabyte in GB, so they do not look like a cap", () => {
    expect(formatSize(1047870769)).toBe("0.98 GB"); // SenseVoice 2024-07-17
    expect(formatSize(1047319737)).toBe("0.98 GB"); // Streaming Paraformer bilingual
    expect(formatSize(1000 * MB)).toBe("0.98 GB");
    expect(formatSize(950 * MB)).toBe("0.93 GB");
    expect(formatSize(949 * MB)).toBe("949 MB");
  });
  it("says ? for what is not a size", () => {
    expect(formatSize(NaN)).toBe("?");
    expect(formatSize(-1)).toBe("?");
  });
});

describe("repoFilesText", () => {
  it("gives each file and the total their own unit", () => {
    const text = repoFilesText({
      name: "a/b",
      total_bytes: 1.5 * GB + 700,
      total_mb: 1536,
      files: [
        { path: "model.onnx", size: 1.5 * GB, sha256: "0123456789abcdef" },
        { path: "config.json", size: 700 },
      ],
    });
    expect(text).toBe(
      "2 files, 1.5 GB in all (every file of the repo, not only the ONNX ones)\n\n" +
        "  1.5 GB  model.onnx  sha256:0123456789ab…\n" +
        "   700 B  config.json",
    );
  });
});
