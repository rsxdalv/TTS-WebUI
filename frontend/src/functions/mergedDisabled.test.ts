import { describe, expect, it } from "vitest";
import type { ModelGroupData } from "../data/models";
import { enginePageHref } from "./enginePath";
import { PYTHON_ENGINE, mergeModelsAndEngines, submenuOf } from "./merged";
import { reactPageGroups } from "./reactPages";

const groups: ModelGroupData[] = [
  {
    id: "text-to-speech",
    title: "Text-to-Speech",
    models: [
      { title: "Off", description: "d", href: "/react/text-to-speech/off", pkg: "tts_webui_extension.off", disabled: true },
      { title: "On", description: "d", href: "/react/text-to-speech/on", pkg: "tts_webui_extension.on" },
    ],
  },
];

describe("a model whose React page is disabled", () => {
  it("opens its engine's page in the lists and has no React variant there", () => {
    const [tts] = mergeModelsAndEngines(groups, null);
    const off = tts.entries.find((e) => e.title === "Off")!;
    expect(off.href).toBe(enginePageHref("tts_webui_extension.off"));
    expect(off.variants).toEqual([{ id: "python-engine", label: PYTHON_ENGINE, href: enginePageHref("tts_webui_extension.off") }]);
    expect(submenuOf(off)).toEqual([]);
    const on = tts.entries.find((e) => e.title === "On")!;
    expect(on.href).toBe("/react/text-to-speech/on");
    expect(on.variants.map((v) => v.id)).toEqual(["python-react"]);
  });

  it("stays in Engines > React page, marked disabled, with its page address", () => {
    const entries = reactPageGroups(groups).flatMap((g) => g.entries);
    expect(entries.map((e) => [e.title, e.href, !!e.disabled])).toEqual([
      ["Off", "/react/text-to-speech/off", true],
      ["On", "/react/text-to-speech/on", false],
    ]);
  });

  it("is the case for Tortoise in the app's own list", () => {
    const tortoise = reactPageGroups().flatMap((g) => g.entries).find((e) => e.title === "Tortoise")!;
    expect(tortoise.disabled).toBe(true);
    expect(tortoise.href).toBe("/react/text-to-speech/tortoise");
  });
});
