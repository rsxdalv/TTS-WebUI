import { describe, expect, it } from "vitest";
import { ENGINES, STAGES, firstPreferred, landingStage, registered, stageHref, stageTitle } from "./registry";

const plain = { id: "x", title: "X", pkg: "p.x" };

describe("landingStage", () => {
  it("is Classic for a missing or unknown stage", () => {
    for (const s of [undefined, "", "classic", "turbo"]) expect(landingStage(s)).toBe("classic");
  });
  it("keeps mirror and lite", () => {
    expect(landingStage("mirror")).toBe("mirror");
    expect(landingStage("lite")).toBe("lite");
  });
  it("reads an old core's custom (the retired generated tab) as lite", () => {
    expect(landingStage("custom")).toBe("lite");
  });
});

describe("registry lookups", () => {
  it("finds an engine by id or package, and not by an object property", () => {
    expect(registered("kokoro")).toBe(ENGINES.kokoro);
    expect(registered(ENGINES.kokoro.pkg)).toBe(ENGINES.kokoro);
    expect(registered("constructor")).toBeUndefined();
    expect(registered("tts_webui_extension.piper")).toBeUndefined();
  });
});

describe("stage addresses", () => {
  it("are the engine's own page, /python/<name>, with the view in ?stage=", () => {
    expect(stageHref("tts_webui_extension.kokoro", "classic")).toBe("/python/kokoro?stage=classic");
    expect(stageHref("tts_webui_extension.kokoro", "mirror")).toBe("/python/kokoro?stage=mirror");
  });
  it("have no dot in the last segment of the path, whatever the package", () => {
    for (const s of STAGES) expect(stageHref("other.pkg", s.id).split("?")[0].split("/").pop()).not.toContain(".");
  });
  it("name Classic the Gradio tab", () => {
    expect(STAGES.map(stageTitle)).toEqual(["Gradio", "Mirror", "Lite", "React"]);
  });
});

describe("firstPreferred", () => {
  const can = (ok: Record<string, boolean | undefined>) => (id: string) => ok[id];
  it("opens on the first preferred view that can be shown", () => {
    expect(firstPreferred(["classic", "bundled"], can({ classic: true, bundled: true }))).toBe("classic");
    expect(firstPreferred(["bundled", "classic"], can({ classic: true, bundled: true }))).toBe("bundled");
  });
  it("falls through a view that cannot be shown (no bundled page, a failed shim), and ends on classic", () => {
    expect(firstPreferred(["bundled", "lite"], can({ bundled: false, lite: true }))).toBe("lite");
    expect(firstPreferred(["bundled", "lite"], can({ bundled: false, lite: false }))).toBe("classic");
    expect(firstPreferred([], can({}))).toBe("classic");
  });
  it("is not known until an earlier preference is: the page does not flash another view first", () => {
    expect(firstPreferred(["bundled", "classic"], can({ bundled: undefined, classic: true }))).toBeUndefined();
    expect(firstPreferred(["classic", "bundled"], can({ classic: true, bundled: undefined }))).toBe("classic");
  });
  it("ignores a name that is not a view", () => {
    expect(firstPreferred(["turbo", "mirror"], can({ mirror: true }))).toBe("mirror");
  });
});
