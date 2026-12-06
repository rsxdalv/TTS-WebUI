import { describe, expect, it, vi } from "vitest";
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

// useLocalStorage reads storage again whenever the default it is given changes identity, and sets state when it does: a fresh
// `[]` on every render was an endless "Maximum update depth exceeded" on the engine page.
describe("useEnabledViews", () => {
  it("hands useLocalStorage the same default every time", async () => {
    const seen: unknown[] = [];
    vi.resetModules();
    vi.doMock("../hooks/useLocalStorage", () => ({ default: (_key: string, initial: unknown) => (seen.push(initial), [initial, () => {}]) }));
    const { useEnabledViews } = await import("./enabledViews");
    useEnabledViews("tts_webui_extension.tortoise_tts");
    useEnabledViews("tts_webui_extension.tortoise_tts");
    useEnabledViews("tts_webui_extension.kokoro");
    expect(seen).toHaveLength(3);
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).toBe(seen[0]);
    vi.doUnmock("../hooks/useLocalStorage");
  });
});
