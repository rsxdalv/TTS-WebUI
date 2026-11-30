import { describe, expect, it } from "vitest";
import { MODEL_GROUPS } from "../data/models";
import { reactPageGroups } from "./reactPages";

describe("reactPageGroups", () => {
  const groups = reactPageGroups();
  const all = groups.flatMap((g) => g.entries);

  it("lists the models that have their own React page, with the engine page of each", () => {
    expect(all.map((e) => e.title)).toEqual(expect.arrayContaining(["Chatterbox", "Tortoise", "Bark", "Musicgen", "RVC"]));
    const tortoise = all.find((e) => e.title === "Tortoise")!;
    expect(tortoise.href).toBe("/react/text-to-speech/tortoise");
    expect(tortoise.engineHref).toBe("/python/tortoise_tts");
  });

  it("leaves out a model whose page is the engine's own page, and groups that have none", () => {
    expect(all.map((e) => e.title)).not.toEqual(expect.arrayContaining(["Whisper"]));
    expect(all.some((e) => e.href.startsWith("/python/"))).toBe(false);
    expect(groups.map((g) => g.id)).not.toContain("conversational-ai"); // Kimi and MiMo only
    expect(groups.every((g) => g.entries.length > 0)).toBe(true);
  });

  it("covers every model that has an engine and a page of its own", () => {
    const expected = MODEL_GROUPS.flatMap((g) => g.models).filter((m) => m.pkg && !m.href.startsWith("/python/"));
    expect(all.length).toBe(expected.length);
  });
});
