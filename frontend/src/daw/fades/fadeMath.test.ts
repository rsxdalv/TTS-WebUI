import { describe, expect, it } from "vitest";
import {
  clampFade,
  fadeFromDrag,
  fadeWidthPx,
  formatSeconds,
  maxFade,
  nextFade,
  parseSeconds,
  retype,
} from "./fadeMath";

describe("fadeMath", () => {
  it("converts between pixels and seconds", () => {
    // 2048 samples per pixel at 48 kHz: one pixel is 42.67 ms
    expect(fadeWidthPx(1, 2048, 48000)).toBeCloseTo(23.4375, 4);
    expect(fadeWidthPx(-1, 2048, 48000)).toBe(0);
    expect(fadeWidthPx(1, 2048, 0)).toBe(0);
  });

  it("limits a fade to the room left by the other one", () => {
    expect(maxFade(10, 3)).toBe(7);
    expect(maxFade(10, 20)).toBe(0);
    expect(clampFade(9, 7)).toBe(7);
    expect(clampFade(-1, 7)).toBe(0);
    expect(clampFade(Number.NaN, 7)).toBe(0);
  });

  it("a fade-in grows to the right, a fade-out to the left", () => {
    const spp = 48000; // one pixel is one second at 48 kHz
    expect(fadeFromDrag("in", 1, 2, spp, 48000, 10)).toBe(3);
    expect(fadeFromDrag("out", 1, 2, spp, 48000, 10)).toBe(0);
    expect(fadeFromDrag("out", 1, -2, spp, 48000, 10)).toBe(3);
    expect(fadeFromDrag("in", 1, 100, spp, 48000, 4)).toBe(4);
  });

  it("removes a fade that is too short and keeps the type", () => {
    expect(nextFade(0.001, { duration: 1, type: "sCurve" })).toBeUndefined();
    expect(nextFade(2, { duration: 1, type: "sCurve" })).toEqual({ duration: 2, type: "sCurve" });
    expect(nextFade(2, undefined)).toEqual({ duration: 2, type: "linear" });
    expect(nextFade(2, undefined, "exponential")).toEqual({ duration: 2, type: "exponential" });
    expect(retype(undefined, "linear")).toBeUndefined();
    expect(retype({ duration: 1, type: "linear" }, "sCurve")).toEqual({ duration: 1, type: "sCurve" });
  });

  it("formats and parses field text", () => {
    expect(formatSeconds(1.23456)).toBe("1.235");
    expect(formatSeconds(2)).toBe("2");
    expect(formatSeconds(0)).toBe("0");
    expect(parseSeconds(" 1,5 ")).toBe(1.5);
    expect(parseSeconds("")).toBeNull();
    expect(parseSeconds("abc")).toBeNull();
  });
});
