import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODEL_GROUPS } from "../data/models";
import { mergeModelsAndEngines, submenuOf } from "./merged";
import { reactPageGroups } from "./reactPages";

const entryNamed = (title: string) => mergeModelsAndEngines(MODEL_GROUPS, null).flatMap((g) => g.entries).find((e) => e.title === title)!;

describe("a model's other pages (Bark)", () => {
  it("the Bark entry lists its link out after the ways to open it, in a new tab; its other pages are tabs of the Bundled page", () => {
    const links = submenuOf(entryNamed("Bark"));
    const texts = links.map((l) => l.text);
    expect(texts).toContain("More Voices ↗");
    expect(texts).not.toContain("Voices");
    expect(texts.indexOf("More Voices ↗")).toBeGreaterThan(texts.indexOf("Python · Engine"));
    expect(entryNamed("Bark").href).toBe("/python/bark");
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
    expect(entry.pages?.map((p) => p.label)).toEqual(["More Voices"]);
  });
});
