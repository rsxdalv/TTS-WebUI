import { describe, expect, it } from "vitest";
import { ENGINES, engineHref, landingStage, registered, stagePageFor } from "./registry";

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

describe("stagePageFor", () => {
  it("sends the shim to a renderer stage, whatever the record says", () => {
    expect(stagePageFor({ variant: "shim", ui_stage: "lite" }, plain)).toBe("lite");
    expect(stagePageFor({ variant: "shim", ui_stage: "custom" }, withTab)).toBe("custom");
    expect(stagePageFor({ variant: "shim", ui_stage: "custom" }, plain)).toBe("lite");
    // only the shim runs although the record says Classic: its frame would be an API server
    expect(stagePageFor({ variant: "shim", ui_stage: "classic" }, plain)).toBe("lite");
  });
  it("keeps the Gradio engine on the frame unless the stage is Mirror", () => {
    expect(stagePageFor({ variant: "", ui_stage: "classic" }, plain)).toBeNull();
    expect(stagePageFor({ ui_stage: "mirror" }, plain)).toBe("mirror");
    // a shim that fell back to Gradio: the engine runs there, the page says why
    expect(stagePageFor({ variant: "", ui_stage: "lite" }, plain)).toBeNull();
    expect(stagePageFor({ variant: "", ui_stage: "custom" }, withTab)).toBeNull();
  });
});

describe("registry lookups", () => {
  it("finds an engine by id or package, and not by an object property", () => {
    expect(registered("kokoro")).toBe(ENGINES.kokoro);
    expect(registered(ENGINES.kokoro.pkg)).toBe(ENGINES.kokoro);
    expect(registered("constructor")).toBeUndefined();
    expect(registered("tts_webui_extension.piper")).toBeUndefined();
  });
  it("ends the overview address of a dotted id with a slash", () => {
    expect(engineHref("kokoro")).toBe("/zero-gradio/kokoro");
    expect(engineHref("tts_webui_extension.piper")).toBe("/zero-gradio/tts_webui_extension.piper/");
    expect(engineHref("kokoro", true)).toBe("/zero-gradio/kokoro?all=1");
    expect(engineHref("tts_webui_extension.piper", true)).toBe("/zero-gradio/tts_webui_extension.piper/?all=1");
  });
});
