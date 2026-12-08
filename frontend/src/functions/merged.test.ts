import { describe, expect, it } from "vitest";
import type { ModelGroupData } from "../data/models";
import type { GradioTab } from "./gradioTabs";
import type { AudioCppModel } from "./audioCppModels";
import { PYTHON_ENGINE, PYTHON_REACT, audioCppName, auxOf, enginePageHref, installedState, mergeModelsAndEngines, splitInstalled, submenuOf } from "./merged";

const groups: ModelGroupData[] = [
  {
    id: "text-to-speech",
    title: "Text-to-Speech",
    models: [
      { title: "Kokoro", description: "k", href: "/text-to-speech/kokoro", pkg: "p.kokoro" },
      { title: "MiniMax", description: "m", href: "/text-to-speech/minimax-tts" },
    ],
  },
  { id: "audio-conversion", title: "Audio Conversion", models: [] },
];

const tab = (label: string, pkg?: string): GradioTab => ({ label, slug: label.toLowerCase(), children: [], pkg });
const tabs: GradioTab[] = [
  { label: "💬 Text-to-Speech", slug: "text-to-speech", children: [tab("Kokoro", "p.kokoro"), tab("Piper", "p.piper")] },
  { label: "🎙️ Transform", slug: "transform", children: [tab("Resemble Enhance", "p.enhance")] },
  { label: "🔧 Tools", slug: "tools", children: [tab("XTTS Fine-tuning", "p.xtts-ft"), tab("No engine")] },
];

describe("splitInstalled", () => {
  const entries = mergeModelsAndEngines(groups, tabs)[0].entries; // Kokoro, MiniMax (no engine), Piper
  const titles = (es: { title: string }[]) => es.map((e) => e.title);

  it("shows everything while the state is unknown", () => {
    const s = splitInstalled(entries, null);
    expect(titles(s.here)).toEqual(["Kokoro", "MiniMax", "Piper"]);
    expect(s.more).toEqual([]);
  });

  it("puts what is not installed under More, and keeps an entry with no engine", () => {
    const s = splitInstalled(entries, { "p.kokoro": true, "p.piper": false });
    expect(titles(s.here)).toEqual(["Kokoro", "MiniMax"]);
    expect(titles(s.more)).toEqual(["Piper"]);
  });

  it("keeps an engine whose state is not listed", () => {
    expect(titles(splitInstalled(entries, { "p.kokoro": false }).here)).toEqual(["MiniMax", "Piper"]);
  });
});

describe("mergeModelsAndEngines", () => {
  it("is just the models while the catalog is unknown", () => {
    const merged = mergeModelsAndEngines(groups, null);
    expect(merged.map((g) => g.id)).toEqual(["text-to-speech"]);
    expect(merged[0].entries.map((e) => e.variants.map((v) => v.label))).toEqual([[PYTHON_REACT], [PYTHON_REACT]]);
  });

  it("makes a model and its engine one entry that opens the React page", () => {
    const [tts] = mergeModelsAndEngines(groups, tabs);
    const kokoro = tts.entries.filter((e) => e.pkg === "p.kokoro");
    expect(kokoro).toHaveLength(1);
    expect(kokoro[0]).toMatchObject({ href: "/text-to-speech/kokoro", kind: "page" });
    expect(kokoro[0].variants).toEqual([
      { id: "python-react", label: PYTHON_REACT, href: "/text-to-speech/kokoro" },
      { id: "python-engine", label: PYTHON_ENGINE, href: enginePageHref("p.kokoro") },
    ]);
  });

  it("gives a Python engine one variant, its page with the manager and the tab (Gradio tab and Zero-Gradio views)", () => {
    const kokoroGroups: ModelGroupData[] = [
      {
        id: "text-to-speech",
        title: "Text-to-Speech",
        models: [{ title: "Kokoro", description: "k", href: "/text-to-speech/kokoro", pkg: "tts_webui_extension.kokoro" }],
      },
    ];
    const kokoroTabs: GradioTab[] = [
      { label: "💬 Text-to-Speech", slug: "text-to-speech", children: [tab("Kokoro", "tts_webui_extension.kokoro")] },
    ];
    const [tts] = mergeModelsAndEngines(kokoroGroups, kokoroTabs);
    // the Hugging Face Spaces of the family come after the builds
    const own = tts.entries[0].variants.filter((v) => !v.label.startsWith("HF Space"));
    expect(own.map((v) => v.label)).toEqual([PYTHON_REACT, PYTHON_ENGINE]);
    expect(own.map((v) => v.href)).toEqual(["/text-to-speech/kokoro", "/python/kokoro"]);
    // an engine the Zero-Gradio registry does not have gets it too
    expect(mergeModelsAndEngines(groups, tabs)[0].entries[0].variants.map((v) => v.label)).toEqual([PYTHON_REACT, PYTHON_ENGINE]);
  });

  it("lists an engine no model has after the models, in the matching group", () => {
    const merged = mergeModelsAndEngines(groups, tabs);
    expect(merged[0].entries.map((e) => e.title)).toEqual(["Kokoro", "MiniMax", "Piper"]);
    expect(merged[0].entries[2]).toMatchObject({ kind: "engine", href: enginePageHref("p.piper") });
    expect(merged[0].entries[2].variants.map((v) => v.label)).toEqual([PYTHON_ENGINE]);
    expect(merged.find((g) => g.id === "audio-conversion")?.entries.map((e) => e.title)).toEqual(["Resemble Enhance"]);
  });

  it("keeps a catalog-only group of its own, without tabs that have no engine", () => {
    const tools = mergeModelsAndEngines(groups, tabs).find((g) => g.id === "tools");
    expect(tools?.title).toBe("Tools");
    expect(tools?.entries.map((e) => e.title)).toEqual(["XTTS Fine-tuning"]);
  });
});

describe("auxOf and submenuOf", () => {
  it("gives a family's About page and Hugging Face Spaces to the package that runs it", () => {
    const aux = auxOf("tts_webui_extension.kokoro");
    expect(aux.about).toEqual({ label: "About Kokoro", href: "/about/kokoro" });
    expect(aux.spaces.length).toBeGreaterThan(0);
    expect(aux.spaces.every((v) => v.id.startsWith("space-") && v.label.startsWith("HF Space"))).toBe(true);
  });

  it("gives nothing to a package in no family", () => {
    expect(auxOf("p.unknown")).toEqual({ spaces: [] });
    expect(auxOf(undefined)).toEqual({ spaces: [] });
  });

  it("lists About first, then the variants, and nothing for an entry that opens directly", () => {
    const direct = { title: "T", description: "", href: "/t", kind: "engine" as const, variants: [{ id: "a", label: "A", href: "/a" }] };
    expect(submenuOf(direct)).toEqual([]);
    const both = { ...direct, about: { label: "About T", href: "/about" }, variants: [...direct.variants, { id: "b", label: "B", href: "/b" }] };
    expect(submenuOf(both).map((l) => l.text)).toEqual(["About T", "A", "B"]);
  });

  it("the MusicGen entry also links AudioGen's About page, which has no menu entry of its own", () => {
    const aux = auxOf("tts_webui_extension.musicgen");
    expect(aux.about).toEqual({ label: "About MusicGen", href: "/about/musicgen" });
    expect(aux.aboutAlso).toEqual([{ label: "About AudioGen", href: "/about/audiogen" }]);
    const entry = { title: "T", description: "", href: "/t", variants: [{ id: "a", label: "A", href: "/a" }], about: aux.about, aboutAlso: aux.aboutAlso, kind: "page" as const };
    expect(submenuOf(entry).map((l) => l.text)).toEqual(["About MusicGen", "About AudioGen", "A"]);
    expect(auxOf("tts_webui_extension.magnet").aboutAlso).toBeUndefined();
  });
});

describe("audio.cpp models", () => {
  const cppGroups: ModelGroupData[] = [
    {
      id: "text-to-speech",
      title: "Text-to-Speech",
      models: [{ title: "Kokoro", description: "k", href: "/text-to-speech/kokoro", pkg: "tts_webui_extension.kokoro" }],
    },
  ];
  const cppModel = (id: string, family: string, name: string, installed: boolean, build_of?: string): AudioCppModel => ({ id, family, name, installed, build_of });
  const cpp = [
    cppModel("kokoro-82m", "kokoro_tts", "Kokoro 82M (audio.cpp)", true, "tts_webui_extension.kokoro"),
    cppModel("magpie-tts-q8-0", "magpie_tts", "MagpieTTS Multilingual 357M Q8_0 GGUF (audio.cpp)", true),
    cppModel("zonos3-mini-ptq", "zonos3", "ZONOS3-Mini PTQ (audio.cpp)", false),
  ];

  it("joins the model that has the same engine as a variant named audio.cpp · name", () => {
    const [tts] = mergeModelsAndEngines(cppGroups, null, cpp);
    const kokoro = tts.entries.find((e) => e.title === "Kokoro")!;
    const cppVariants = kokoro.variants.filter((v) => v.id.startsWith("audiocpp-"));
    expect(kokoro.variants[0].label).toBe(PYTHON_REACT);
    expect(cppVariants.map((v) => v.label)).toEqual(["audio.cpp · Kokoro 82M"]);
    expect(cppVariants[0].href).toBe("/audiocpp/kokoro-82m");
    expect(kokoro.audiocpp).toEqual(["kokoro-82m"]);
  });

  it("drops the audio.cpp mark from a name, keeping what else is in the brackets", () => {
    expect(audioCppName(cppModel("a", "x", "Kokoro 82M (audio.cpp)", true))).toBe("Kokoro 82M");
    expect(audioCppName(cppModel("a", "x", "Pocket TTS (English, audio.cpp)", true))).toBe("Pocket TTS (English)");
  });

  it("makes an entry of its own for a model with no counterpart, in Text-to-Speech", () => {
    const [tts] = mergeModelsAndEngines(cppGroups, null, cpp);
    const magpie = tts.entries.find((e) => e.title.startsWith("MagpieTTS"))!;
    expect(magpie).toMatchObject({ href: "/audiocpp/magpie-tts-q8-0", kind: "engine" });
    expect(magpie.variants.map((v) => v.label)).toEqual(["audio.cpp · MagpieTTS Multilingual 357M Q8_0 GGUF"]);
  });

  it("does not list a model that is not installed and has no counterpart", () => {
    const [tts] = mergeModelsAndEngines(cppGroups, null, cpp);
    expect(tts.entries.map((e) => e.title)).toEqual(["Kokoro", "MagpieTTS Multilingual 357M Q8_0 GGUF"]);
  });

  it("takes the audio.cpp state as the entry's state, and installed if either is", () => {
    const [tts] = mergeModelsAndEngines(cppGroups, null, cpp);
    const [kokoro, magpie] = tts.entries;
    expect(installedState(magpie, null, cpp)).toBe(true);
    expect(installedState(magpie, null, null)).toBeNull();
    expect(installedState(kokoro, { "tts_webui_extension.kokoro": false }, cpp)).toBe(true);
    expect(splitInstalled(tts.entries, null, cpp).more).toEqual([]);
  });
});
