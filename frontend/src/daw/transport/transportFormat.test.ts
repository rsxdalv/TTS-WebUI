import { describe, expect, it } from "vitest";
import { MASTER_MAX, clampVolume, formatVolume, modifierName, shortcutTitles } from "./transportFormat";

describe("transportFormat", () => {
  it("clamps the master volume to 0..1.5 and maps non-numbers to unity", () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(0.4)).toBe(0.4);
    expect(clampVolume(9)).toBe(MASTER_MAX);
    expect(clampVolume(Number.NaN)).toBe(1);
    expect(clampVolume(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("shows the volume as a percentage", () => {
    expect(formatVolume(1)).toBe("100%");
    expect(formatVolume(1.5)).toBe("150%");
    expect(formatVolume(0)).toBe("0%");
  });

  it("names the modifier by platform", () => {
    expect(modifierName("MacIntel")).toBe("Cmd");
    expect(modifierName("Win32")).toBe("Ctrl");
    expect(shortcutTitles("Win32").undo).toBe("Undo (Ctrl+Z)");
    expect(shortcutTitles("MacIntel").redo).toBe("Redo (Cmd+Shift+Z)");
    expect(shortcutTitles("Win32").play).toContain("Space");
  });
});
