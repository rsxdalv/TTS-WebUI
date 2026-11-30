import { describe, expect, it } from "vitest";
import { formatBytes } from "./formatBytes";

describe("formatBytes", () => {
  it("uses binary units with a size that reads easily", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1536)).toBe("1.50 KB");
    expect(formatBytes(10 * 1024 * 1024)).toBe("10.0 MB");
    expect(formatBytes(167623847936)).toBe("156 GB");
    expect(formatBytes(2 * 1024 ** 4)).toBe("2.00 TB");
  });
  it("says ? for what is not a size", () => {
    expect(formatBytes(NaN)).toBe("?");
    expect(formatBytes(-1)).toBe("?");
  });
});
