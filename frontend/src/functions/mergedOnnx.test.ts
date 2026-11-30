import { describe, expect, it } from "vitest";
import type { MergedEntry, MergedGroup } from "./merged";
import { ONNX_REACT, addOnnx, familyEngines, onnxMenu, onnxStates, pickers } from "./mergedOnnx";
import type { OnnxEngine } from "./onnxEngines";

const engine = (pkg: string, name: string, installed: boolean): OnnxEngine => ({
  package: pkg,
  name,
  installed,
  voices: 8,
  language: "en",
  license: "Apache-2.0",
  platform_ready: true,
});

const entry = (title: string, pkg?: string): MergedEntry => ({
  title,
  description: "",
  href: `/x/${title}`,
  pkg,
  variants: [{ id: "python-gradio", label: "Python · Gradio tab", href: `/x/${title}` }],
  kind: "engine",
});

const groups = (): MergedGroup[] => [
  { id: "text-to-speech", title: "Text-to-Speech", entries: [entry("Kitten TTS", "tts_webui_extension.kitten_tts")] },
];

const kitten = engine("tts_webui_onnx.kitten_nano", "Kitten TTS nano (ONNX)", true);

describe("addOnnx", () => {
  it("joins the entry it is a build of, as a variant after the Python ones", () => {
    const g = groups();
    addOnnx(g, [kitten]);
    expect(g[0].entries).toHaveLength(1);
    expect(g[0].entries[0].variants.map((v) => v.label)).toEqual(["Python · Gradio tab", ONNX_REACT]);
    expect(g[0].entries[0].variants[1].href).toBe("/onnx/tts_webui_onnx.kitten_nano");
    expect(g[0].entries[0].onnx).toEqual(["tts_webui_onnx.kitten_nano"]);
  });

  it("is an entry of its own at the end of Text-to-Speech when there is nothing to join", () => {
    const g = groups();
    addOnnx(g, [engine("tts_webui_onnx.other", "Other (ONNX)", false)]);
    const last = g[0].entries[g[0].entries.length - 1];
    expect(last).toMatchObject({ title: "Other (ONNX)", href: "/onnx/tts_webui_onnx.other", onnx: ["tts_webui_onnx.other"] });
    expect(last.variants.map((v) => v.label)).toEqual([ONNX_REACT]);
  });

  it("makes the Text-to-Speech group when there is none", () => {
    const g: MergedGroup[] = [];
    addOnnx(g, [kitten]);
    expect(g.map((x) => x.id)).toEqual(["text-to-speech"]);
  });
});

describe("onnxStates", () => {
  it("reads the state of the engines an entry has, and nothing for an entry with none", () => {
    const g = groups();
    addOnnx(g, [kitten]);
    expect(onnxStates(g[0].entries[0], [kitten])).toEqual([true]);
    expect(onnxStates(g[0].entries[0], null)).toEqual([]);
    expect(onnxStates(entry("Plain"), [kitten])).toEqual([]);
  });
});

const user = (pkg: string, name: string, family: string, language: string): OnnxEngine => ({
  ...engine(pkg, name, true),
  user: true,
  family,
  language,
});
const micro = user("onnx:kitten-micro-en-v0_8", "Kitten micro 0.8 (en)", "kitten", "en");
const mini = user("onnx:kitten-mini-en-v0_8", "Kitten mini 0.8 (en)", "kitten", "en");
const amy = { ...user("onnx:vits-piper-en_US-amy-low", "Piper en_US, amy, low", "piper", "en_US"), voice: "amy, low" };
const amy8 = { ...user("onnx:vits-piper-en_US-amy-low-int8", "Piper en_US, amy, low, int8", "piper", "en_US"), voice: "amy, low", precision: "int8" };
const thorsten = { ...user("onnx:vits-piper-de_DE-thorsten-low", "Piper de_DE, thorsten, low", "piper", "de_DE"), voice: "thorsten, low" };

describe("addOnnx, models installed from the catalog", () => {
  it("puts the Kitten models in the Kitten TTS entry, each named, the pinned nano keeping its label", () => {
    const g = groups();
    addOnnx(g, [kitten, micro, mini]);
    expect(g[0].entries).toHaveLength(1);
    expect(g[0].entries[0].variants.map((v) => v.label)).toEqual([
      "Python · Gradio tab",
      ONNX_REACT,
      "ONNX · Kitten micro 0.8 (en)",
      "ONNX · Kitten mini 0.8 (en)",
    ]);
    expect(g[0].entries[0].onnx).toEqual([kitten.package, micro.package, mini.package]);
  });

  it("makes one Piper entry of all the voices, with one link, not an entry or a link each", () => {
    const g = groups();
    addOnnx(g, [amy, amy8, thorsten]);
    expect(g[0].entries.map((e) => e.title)).toEqual(["Kitten TTS", "Piper (ONNX)"]);
    const piper = g[0].entries[1];
    expect(piper.description).toBe("3 voices");
    expect(piper.variants.map((v) => v.label)).toEqual(["ONNX · Piper"]);
    expect(piper.href).toBe("/onnx/onnx%3Avits-piper-en_US-amy-low");
    expect(piper.onnx).toEqual([amy.package, amy8.package, thorsten.package]);
  });

  it("puts one Piper link in the existing Piper TTS entry, not a second Piper", () => {
    const g = groups();
    g[0].entries.push(entry("Piper TTS", "tts_webui_extension.piper_tts"));
    addOnnx(g, [amy, amy8, thorsten]);
    expect(g[0].entries.map((e) => e.title)).toEqual(["Kitten TTS", "Piper TTS"]);
    const piper = g[0].entries[1];
    expect(piper.onnx).toEqual([amy.package, amy8.package, thorsten.package]);
    expect(piper.variants.map((v) => v.label)).toEqual(["Python · Gradio tab", "ONNX · Piper"]);
  });

  it("keeps a model of a family it does not know as an entry of its own", () => {
    const g = groups();
    addOnnx(g, [{ ...engine("onnx:odd", "Odd", true), user: true }]);
    expect(g[0].entries.map((e) => e.title)).toEqual(["Kitten TTS", "Odd"]);
  });
});

describe("onnxMenu", () => {
  it("lists the pinned and Kitten models flat and the Piper voices as one link", () => {
    const m = onnxMenu([kitten, micro, amy, amy8, thorsten]);
    expect(m.map((n) => n.text)).toEqual(["Kitten TTS nano (ONNX)", "Kitten micro 0.8 (en)", "Piper (3)"]);
  });

  it("is flat when there is no folder family", () => {
    expect(onnxMenu([kitten, mini]).map((n) => n.href)).toEqual([
      "/onnx/tts_webui_onnx.kitten_nano",
      "/onnx/onnx%3Akitten-mini-en-v0_8",
    ]);
  });
});

describe("pickers", () => {
  const all = [kitten, micro, amy, amy8, thorsten];
  it("picks among the engines of the family only, and nothing for a Kitten model", () => {
    expect(familyEngines(all, amy).map((e) => e.package)).toEqual([amy.package, amy8.package, thorsten.package]);
    expect(familyEngines(all, micro)).toEqual([]);
  });

  it("narrows languages, voices and builds one by one, a build without a mark being default", () => {
    const p = pickers(familyEngines(all, amy), amy);
    expect(p.languages).toEqual(["de_DE", "en_US"]);
    expect(p.voices).toEqual(["amy, low"]);
    expect(p.precisions).toEqual(["default", "int8"]);
  });

  it("lands on an engine that exists when the language changes, and keeps the build when it can", () => {
    const p = pickers(familyEngines(all, amy), amy);
    expect(p.pick("de_DE")?.package).toBe(thorsten.package);
    expect(p.pick("en_US", "amy, low", "int8")?.package).toBe(amy8.package);
    expect(p.pick("en_US", "amy, low", "fp16")?.package).toBe(amy.package);
  });
});
