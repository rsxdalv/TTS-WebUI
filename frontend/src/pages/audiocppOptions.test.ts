import { describe, expect, it } from "vitest";
import { optionValue, type ModelOption } from "./audiocpp";

const num: ModelOption = { name: "duration_sec", type: "float", default: 10 };
const int: ModelOption = { name: "num_steps", type: "int" };
const flag: ModelOption = { name: "append_duration_suffix", type: "bool", default: true };
const text: ModelOption = { name: "negative_prompt", type: "string" };

describe("optionValue", () => {
  it("sends only what the user changed", () => {
    expect(optionValue(num, undefined)).toBeUndefined();
    expect(optionValue(num, "")).toBeUndefined();
    expect(optionValue(num, "  ")).toBeUndefined();
  });
  it("sends numbers as numbers", () => {
    expect(optionValue(num, "2.5")).toBe(2.5);
    expect(optionValue(int, "20")).toBe(20);
    expect(optionValue(num, "abc")).toBeUndefined();
  });
  it("sends a switch as a boolean, text as it is", () => {
    expect(optionValue(flag, false)).toBe(false);
    expect(optionValue(flag, true)).toBe(true);
    expect(optionValue(text, "music")).toBe("music");
  });
});
