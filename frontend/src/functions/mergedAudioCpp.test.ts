import { describe, expect, it } from "vitest";
import type { AudioCppModel } from "./audioCppModels";
import { mergeModelsAndEngines } from "./merged";

// as the platform lists it: what each is a build of, or the group it folds into, and a short name for the menu
const cpp = (id: string, family: string, name: string, more: Partial<AudioCppModel> = {}): AudioCppModel => ({ id, family, name, installed: true, ...more });
const pocketGroup = { group: "pocket-tts", group_title: "Pocket TTS" };

const pocketEn = cpp("pocket-tts-en", "pocket_tts", "Pocket TTS (English, audio.cpp)", { ...pocketGroup, variant_label: "English q8" });
const pocketSmall = cpp("pocket-tts-small-english-18m-refl-f32", "pocket_tts_small", "PocketTTS Small English 18m ReFL F32 GGUF (audio.cpp)", { ...pocketGroup, variant_label: "Small 18M (experimental)" });

const tts = (models: AudioCppModel[]) =>
  mergeModelsAndEngines([{ id: "text-to-speech", title: "Text-to-Speech", models: [] }], null, models).find((g) => g.id === "text-to-speech")!;

describe("audio.cpp models of one family with no Python build", () => {
  it("are one Pocket TTS entry with the family's variant names and its About page, not one entry each", () => {
    const g = tts([pocketEn, pocketSmall]);
    const pocket = g.entries.filter((e) => e.audiocpp?.some((id) => id.startsWith("pocket")));
    expect(pocket).toHaveLength(1);
    expect(pocket[0].title).toBe("Pocket TTS");
    expect(pocket[0].variants.map((v) => v.label)).toEqual(["audio.cpp · English q8", "audio.cpp · Small 18M (experimental)"]);
    expect(pocket[0].variants.map((v) => v.href)).toEqual(["/audiocpp/pocket-tts-en", "/audiocpp/pocket-tts-small-english-18m-refl-f32"]);
    expect(pocket[0].audiocpp).toEqual([pocketEn.id, pocketSmall.id]);
    expect(pocket[0].about?.label).toBe("About Pocket TTS");
  });

  it("stay an entry of their own when the family is not known", () => {
    const g = tts([cpp("odd", "odd_tts", "Odd (audio.cpp)")]);
    expect(g.entries.map((e) => e.title)).toEqual(["Odd"]);
  });
});
