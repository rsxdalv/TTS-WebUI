import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODEL_GROUPS } from "../data/models";
import { mergeModelsAndEngines, submenuOf } from "./merged";
import { reactPageGroups } from "./reactPages";

const entryNamed = (title: string) => mergeModelsAndEngines(MODEL_GROUPS, null).flatMap((g) => g.entries).find((e) => e.title === title)!;

describe("a model's other pages (Bark)", () => {
  it("the Bark entry lists its helper pages after the ways to open it, the external one in a new tab", () => {
    const links = submenuOf(entryNamed("Bark"));
    const texts = links.map((l) => l.text);
    expect(texts).toEqual(expect.arrayContaining(["Voice Generation", "Voices", "Settings", "More Voices ↗"]));
    expect(texts.indexOf("Voice Generation")).toBeGreaterThan(texts.indexOf("Python · React page"));
    expect(links.find((l) => l.text === "Voices")?.href).toBe("/react/text-to-speech/bark/voices");
    const more = links.find((l) => l.text.startsWith("More Voices"))!;
    expect(more.target).toBe("_blank");
    expect(more.href.startsWith("https://ttswebui.com/promptecho/")).toBe(true);
    expect(links.filter((l) => l.target).length).toBe(1);
  });

  it("every helper page is a route of the app, and a model with no pages has none", () => {
    const routes = fs.readFileSync(path.join(__dirname, "..", "routes.tsx"), "utf8");
    const pages = MODEL_GROUPS.flatMap((g) => g.models).flatMap((m) => m.pages ?? []);
    expect(pages.length).toBeGreaterThan(0);
    for (const p of pages.filter((p) => !p.external)) expect(routes).toContain(`"${p.href}"`);
    expect(entryNamed("Kokoro").pages).toBeUndefined();
  });

  it("the React page list carries the pages of an entry", () => {
    const entry = reactPageGroups().flatMap((g) => g.entries).find((e) => e.title === "Bark")!;
    expect(entry.pages?.map((p) => p.label)).toEqual(["Voice Generation", "Voices", "Settings", "More Voices"]);
  });
});
