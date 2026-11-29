import { describe, expect, it } from "vitest";
import type { ModelGroupData } from "../data/models";
import type { GradioTab } from "./gradioTabs";
import { PYTHON_GRADIO, PYTHON_REACT, enginePageHref, mergeModelsAndEngines, splitInstalled } from "./merged";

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
      { id: "python-gradio", label: PYTHON_GRADIO, href: enginePageHref("p.kokoro") },
    ]);
  });

  it("adds the Zero-Gradio stages as variants for an engine the registry has, named Python · Zero · stage", () => {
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
    expect(tts.entries[0].variants.map((v) => v.label)).toEqual([
      PYTHON_REACT,
      PYTHON_GRADIO,
      "Python · Zero · Classic",
      "Python · Zero · Mirror",
      "Python · Zero · Lite",
      "Python · Zero · Custom",
    ]);
    expect(tts.entries[0].variants[3].href).toBe("/zero-gradio/kokoro/mirror");
    // an engine the registry does not have gets none
    expect(mergeModelsAndEngines(groups, tabs)[0].entries[0].variants.map((v) => v.label)).toEqual([PYTHON_REACT, PYTHON_GRADIO]);
  });

  it("lists an engine no model has after the models, in the matching group", () => {
    const merged = mergeModelsAndEngines(groups, tabs);
    expect(merged[0].entries.map((e) => e.title)).toEqual(["Kokoro", "MiniMax", "Piper"]);
    expect(merged[0].entries[2]).toMatchObject({ kind: "engine", href: enginePageHref("p.piper") });
    expect(merged[0].entries[2].variants.map((v) => v.label)).toEqual([PYTHON_GRADIO]);
    expect(merged.find((g) => g.id === "audio-conversion")?.entries.map((e) => e.title)).toEqual(["Resemble Enhance"]);
  });

  it("keeps a catalog-only group of its own, without tabs that have no engine", () => {
    const tools = mergeModelsAndEngines(groups, tabs).find((g) => g.id === "tools");
    expect(tools?.title).toBe("Tools");
    expect(tools?.entries.map((e) => e.title)).toEqual(["XTTS Fine-tuning"]);
  });
});
