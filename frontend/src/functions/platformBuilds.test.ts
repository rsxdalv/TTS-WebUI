import { describe, expect, it } from "vitest";
import type { MergedEntry, MergedGroup } from "./merged";
import { addBuilds, audioCppBuilds, type PlatformBuild } from "./platformBuilds";
import type { AudioCppModel } from "./audioCppModels";

const entry = (title: string, pkg?: string): MergedEntry => ({
  title,
  description: "",
  href: `/x/${title}`,
  pkg,
  variants: [{ id: "python", label: "Python", href: `/x/${title}` }],
  kind: "engine",
});
const groups = (): MergedGroup[] => [{ id: "text-to-speech", title: "Text-to-Speech", entries: [entry("Kokoro", "p.kokoro")] }];

const build = (id: string, over: Partial<PlatformBuild> = {}): PlatformBuild => ({
  platform: "audiocpp",
  ids: [id],
  variant: { id: `audiocpp-${id}`, label: `audio.cpp · ${id}`, href: `/audiocpp/${id}` },
  title: id,
  ...over,
});

describe("addBuilds", () => {
  it("joins the entry the platform says it is a build of, and counts its state for the entry", () => {
    const g = groups();
    addBuilds(g, [build("k", { buildOf: "p.kokoro" })]);
    expect(g[0].entries).toHaveLength(1);
    expect(g[0].entries[0].variants.map((v) => v.label)).toEqual(["Python", "audio.cpp · k"]);
    expect(g[0].entries[0].audiocpp).toEqual(["k"]);
  });

  it("folds the models of one group into one entry with the group's title and About page", () => {
    const g = groups();
    const about = { label: "About Pocket", href: "/about/pocket" };
    addBuilds(g, [build("a", { group: "pocket", groupTitle: "Pocket" }), build("b", { group: "pocket", groupTitle: "Pocket" })], (id) =>
      id === "pocket" ? about : undefined
    );
    const pocket = g[0].entries[1];
    expect(g[0].entries).toHaveLength(2);
    expect(pocket).toMatchObject({ title: "Pocket", about, audiocpp: ["a", "b"], href: "/audiocpp/a" });
    expect(pocket.variants.map((v) => v.label)).toEqual(["audio.cpp · a", "audio.cpp · b"]);
  });

  it("puts a family of two platforms in one entry when its Python build is not in the menu, with a badge per runtime", () => {
    const g = groups();
    addBuilds(g, [
      build("gguf", { buildOf: "p.not_listed", group: "piper", groupTitle: "Piper", tags: ["audiocpp"] }),
      build("voices", { platform: "onnx", buildOf: "p.not_listed", group: "piper", groupTitle: "Piper", tags: ["onnx"] }),
    ]);
    expect(g[0].entries.map((e) => e.title)).toEqual(["Kokoro", "Piper"]);
    expect(g[0].entries[1]).toMatchObject({ audiocpp: ["gguf"], onnx: ["voices"], tags: ["audiocpp", "onnx"] });
    expect(g[0].entries[1].variants).toHaveLength(2);
  });

  it("is an entry of its own when it is a build of nothing and in no group, and falls back to its own entry when the target is not there", () => {
    const g = groups();
    addBuilds(g, [build("m"), build("n", { buildOf: "p.not_there" })]);
    expect(g[0].entries.map((e) => e.title)).toEqual(["Kokoro", "m", "n"]);
  });

  it("makes the Text-to-Speech group when there is none", () => {
    const g: MergedGroup[] = [];
    addBuilds(g, [build("m")]);
    expect(g.map((x) => x.id)).toEqual(["text-to-speech"]);
  });

  it("puts a new sound-effect or music entry in Audio/Music Generation, and folds a group of both into one entry", () => {
    const g: MergedGroup[] = [...groups(), { id: "audio-music-generation", title: "Audio/Music Generation", entries: [entry("MusicGen", "p.musicgen")] }];
    addBuilds(g, [
      build("sfx", { task: "sfx", group: "sa3", groupTitle: "Stable Audio 3" }),
      build("music", { task: "music", group: "sa3", groupTitle: "Stable Audio 3" }),
      build("moss", { task: "sfx" }),
    ]);
    expect(g[0].entries.map((e) => e.title)).toEqual(["Kokoro"]);
    expect(g[1].entries.map((e) => e.title)).toEqual(["MusicGen", "Stable Audio 3", "moss"]);
    expect(g[1].entries[1]).toMatchObject({ audiocpp: ["sfx", "music"], href: "/audiocpp/sfx" });
  });

  it("puts voice conversion and separation in Audio Conversion, speech and unknown tasks in Text-to-Speech", () => {
    const g = groups();
    addBuilds(g, [build("vc", { task: "vc" }), build("sep", { task: "sep" }), build("t", { task: "tts" }), build("odd", { task: "align" }), build("none")]);
    expect(g.map((x) => x.id)).toEqual(["text-to-speech", "audio-conversion"]);
    expect(g[0].entries.map((e) => e.title)).toEqual(["Kokoro", "t", "odd", "none"]);
    expect(g[1]).toMatchObject({ title: "Audio Conversion" });
    expect(g[1].entries.map((e) => e.title)).toEqual(["vc", "sep"]);
  });

  it("puts speech-to-text in Speech-to-Text", () => {
    const g = groups();
    addBuilds(g, [build("w", { task: "asr" })]);
    expect(g.map((x) => x.id)).toEqual(["text-to-speech", "speech-to-text"]);
    expect(g[1].entries.map((e) => e.title)).toEqual(["w"]);
  });

  it("still joins the entry it is a build of, whatever its task", () => {
    const g = groups();
    addBuilds(g, [build("k", { task: "sfx", buildOf: "p.kokoro" })]);
    expect(g).toHaveLength(1);
    expect(g[0].entries[0].audiocpp).toEqual(["k"]);
  });

  it("keeps the state lists of the platforms apart", () => {
    const g = groups();
    addBuilds(g, [build("k", { buildOf: "p.kokoro" }), build("o", { platform: "onnx", buildOf: "p.kokoro" })]);
    expect(g[0].entries[0]).toMatchObject({ audiocpp: ["k"], onnx: ["o"] });
  });
});

describe("audioCppBuilds", () => {
  it("carries what the platform says and names the variant without the audio.cpp mark", () => {
    const m: AudioCppModel = { id: "p", name: "Pocket TTS (English, audio.cpp)", installed: true, group: "pocket-tts", group_title: "Pocket TTS" };
    expect(audioCppBuilds([m])[0]).toMatchObject({
      group: "pocket-tts",
      groupTitle: "Pocket TTS",
      title: "Pocket TTS (English)",
      variant: { label: "audio.cpp · Pocket TTS (English)", href: "/audiocpp/p" },
    });
  });

  it("passes the task on, so a sound-effect model is not filed as speech", () => {
    const m: AudioCppModel = { id: "sa3", name: "Stable Audio 3 Small SFX Q8_0 GGUF (audio.cpp)", installed: true, group: "stable-audio-3", task: "sfx" };
    expect(audioCppBuilds([m])[0].task).toBe("sfx");
    const g = groups();
    addBuilds(g, audioCppBuilds([m]));
    expect(g.map((x) => x.id)).toEqual(["text-to-speech", "audio-music-generation"]);
  });
});
