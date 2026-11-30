import { describe, expect, it } from "vitest";
import { ENGINES, STAGES, landingStage, registered, stageHref, stageTitle, uiHref } from "./registry";

const plain = { id: "x", title: "X", pkg: "p.x" };
const withTab = { ...plain, generated: async () => ({ default: () => null }) };

describe("landingStage", () => {
  it("is Classic for a missing or unknown stage", () => {
    for (const s of [undefined, "", "classic", "turbo"]) expect(landingStage(s, plain)).toBe("classic");
  });
  it("keeps mirror and lite", () => {
    expect(landingStage("mirror", plain)).toBe("mirror");
    expect(landingStage("lite", plain)).toBe("lite");
  });
  it("shows Custom only when the engine has a generated tab", () => {
    expect(landingStage("custom", withTab)).toBe("custom");
    expect(landingStage("custom", plain)).toBe("lite");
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
  it("are one page, /python/<name>/ui, with the view in ?stage=", () => {
    expect(uiHref("tts_webui_extension.kokoro")).toBe("/python/kokoro/ui");
    expect(stageHref("tts_webui_extension.kokoro", "classic")).toBe("/python/kokoro/ui?stage=classic");
    expect(stageHref("tts_webui_extension.kokoro", "mirror")).toBe("/python/kokoro/ui?stage=mirror");
  });
  it("have no dot in the last segment of the path, whatever the package", () => {
    for (const s of STAGES) expect(stageHref("other.pkg", s.id).split("?")[0].split("/").pop()).not.toContain(".");
  });
  it("name Classic the Gradio tab", () => {
    expect(STAGES.map(stageTitle)).toEqual(["Gradio tab", "Mirror", "Lite", "Custom"]);
  });
});
