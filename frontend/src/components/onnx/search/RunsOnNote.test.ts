import { describe, expect, it } from "vitest";
import { enginesText } from "./RunsOnNote";

describe("enginesText", () => {
  it("says one engine once", () => {
    expect(enginesText({ "sherpa-onnx v1.13.8": 973 })).toBe("All results run on sherpa-onnx v1.13.8.");
  });
  it("names the exceptions when versions differ", () => {
    expect(enginesText({ "sherpa-onnx v2.0.3": 2, "sherpa-onnx v1.13.8": 970, "sherpa-onnx v2.0.4": 1 })).toBe(
      "All results run here: most on sherpa-onnx v1.13.8, 2 on v2.0.3, 1 on v2.0.4.",
    );
  });
  it("says nothing without engines", () => {
    expect(enginesText({})).toBe("");
  });
});
