import { describe, expect, it } from "vitest";
import type { MergedEntry, MergedGroup } from "./merged";
import { ONNX_REACT, addOnnx, onnxStates } from "./mergedOnnx";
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
