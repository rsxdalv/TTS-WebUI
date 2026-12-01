import { describe, expect, it } from "vitest";
import { extraViews, isVisible } from "./enabledViews";

const tortoise = { supported: ["classic", "mirror", "lite", "bundled"], preferred: ["classic", "bundled"], declared: true };

describe("which views are in the choice", () => {
  it("shows the preferred views by default, and the supported ones the user turned on", () => {
    const shown = (enabled: string[]) => (["classic", "mirror", "lite", "bundled"] as const).filter((id) => isVisible(tortoise, enabled, id));
    expect(shown([])).toEqual(["classic", "bundled"]);
    expect(shown(["lite"])).toEqual(["classic", "lite", "bundled"]);
    expect(isVisible({ ...tortoise, supported: ["classic", "bundled"] }, ["lite"], "lite")).toBe(false); // not supported: turning it on does nothing
  });
  it("shows every view for an extension that declared none, or from an older core", () => {
    for (const id of ["classic", "mirror", "lite", "bundled"] as const) {
      expect(isVisible({ supported: ["classic"], preferred: ["classic"], declared: false }, [], id)).toBe(true);
      expect(isVisible(undefined, [], id)).toBe(true);
    }
  });
  it("offers to turn on only the supported views that are not preferred", () => {
    expect(extraViews(tortoise)).toEqual(["mirror", "lite"]);
    expect(extraViews({ ...tortoise, declared: false })).toEqual([]);
    expect(extraViews(undefined)).toEqual([]);
  });
});
