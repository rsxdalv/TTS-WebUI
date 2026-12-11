import { describe, expect, it } from "vitest";
import { byPrecision, marksOf, otherPrecisions } from "./precision";
import type { Entry } from "./types";

const build = (precision: string, variant_label = "", variants?: Entry[]) =>
  ({ precision, variant_label, variants }) as Entry;

describe("precision", () => {
  it("drops the badged precision from the marks and keeps the rest", () => {
    expect(marksOf(build("int8", "medium, int8, 2024-01-01"))).toBe("medium, 2024-01-01");
    expect(marksOf(build("int8", "int8"))).toBe("");
    expect(marksOf(build("int4", "int4, int8"))).toBe("int8");
    expect(marksOf(build("", "medium"))).toBe("medium");
  });

  it("lists what the other builds of a stack come in, once each, int8 first", () => {
    const all = [build("int8"), build("fp32"), build("fp16"), build("fp16"), build("")];
    expect(otherPrecisions(build("int8", "", all))).toEqual(["fp16", "fp32"]);
    expect(otherPrecisions(build("", "", all))).toEqual(["int8", "fp16", "fp32"]);
    expect(otherPrecisions(build("int8"))).toEqual([]);
  });

  it("orders the usual ones first", () => {
    expect(["q4", "fp32", "int4", "int8"].sort(byPrecision)).toEqual(["int8", "fp32", "int4", "q4"]);
  });
});
