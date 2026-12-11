import { describe, expect, it } from "vitest";
import { downloadsHint, formatCount, sourceHint } from "./counts";

describe("download counts", () => {
  it("formats compactly", () => {
    expect([0, 987, 1234, 12345, 939120, 999999, 1834221, 23400000].map(formatCount)).toEqual([
      "0", "987", "1.2K", "12K", "939K", "1M", "1.8M", "23M",
    ]);
  });
  it("names the source and warns against comparing", () => {
    expect(downloadsHint({ origin: "sherpa-onnx", downloads: 1834221 })).toContain("1,834,221 GitHub release downloads");
    expect(downloadsHint({ origin: "huggingface", downloads: 5 })).toContain("Hugging Face downloads");
    expect(sourceHint({ origin: "huggingface" })).toContain("don't compare");
  });
});
