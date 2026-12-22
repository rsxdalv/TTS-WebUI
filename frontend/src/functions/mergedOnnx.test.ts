import { describe, expect, it } from "vitest";
import type { MergedEntry, MergedGroup } from "./merged";
import { ONNX_REACT, addOnnx, familyEngines, onnxStates, pickers, onnxBuilds } from "./mergedOnnx";
import type { OnnxEngine, OnnxShape } from "./onnxEngines";

const KITTEN = "tts_webui_extension.kitten_tts";
const PIPER = "tts_webui_extension.piper_tts";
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

// the server says what each is a build of
const kitten = { ...engine("tts_webui_onnx.kitten_nano", "Kitten TTS nano (ONNX)", true), build_of: KITTEN };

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
    expect(last).toMatchObject({ title: "Other", tags: ["onnx"], href: "/onnx/tts_webui_onnx.other", onnx: ["tts_webui_onnx.other"] });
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
  ...(family === "kitten" ? { build_of: KITTEN } : family === "piper" ? { build_of: PIPER } : {}),
});
// the Kitten family as the server lists it: the pinned nano (not a user model) and the catalog ones say the same things
const nano = { ...engine("tts_webui_onnx.kitten_nano", "Kitten TTS nano 0.8 (ONNX)", true), family: "kitten", build_of: KITTEN, size: "nano 0.8", precision: "int8" };
const micro = { ...user("onnx:kitten-micro-en-v0_8", "Kitten micro 0.8 (en)", "kitten", "en"), size: "micro 0.8" };
const mini = { ...user("onnx:kitten-mini-en-v0_8", "Kitten mini 0.8 (en)", "kitten", "en"), size: "mini 0.8" };
const amy = { ...user("onnx:vits-piper-en_US-amy-low", "Piper en_US, amy, low", "piper", "en_US"), voice: "amy, low" };
const amy8 = { ...user("onnx:vits-piper-en_US-amy-low-int8", "Piper en_US, amy, low, int8", "piper", "en_US"), voice: "amy, low", precision: "int8" };
const thorsten = { ...user("onnx:vits-piper-de_DE-thorsten-low", "Piper de_DE, thorsten, low", "piper", "de_DE"), voice: "thorsten, low" };

describe("addOnnx, models installed from the catalog", () => {
  it("puts the Kitten sizes, the pinned nano with them, in the Kitten TTS entry as one link", () => {
    const g = groups();
    addOnnx(g, [nano, micro, mini]);
    expect(g[0].entries).toHaveLength(1);
    expect(g[0].entries[0].variants.map((v) => v.label)).toEqual(["Python · Gradio tab", "ONNX · Kitten"]);
    expect(g[0].entries[0].variants[1].href).toBe("/onnx/tts_webui_onnx.kitten_nano");
    expect(g[0].entries[0].onnx).toEqual([nano.package, micro.package, mini.package]);
  });

  it("opens the first installed Kitten size from the link", () => {
    const g = groups();
    addOnnx(g, [{ ...nano, installed: false }, micro, mini]);
    expect(g[0].entries[0].variants[1].href).toBe("/onnx/onnx%3Akitten-micro-en-v0_8");
  });

  it("makes one Piper entry of all the voices, with one link, not an entry or a link each", () => {
    const g = groups();
    addOnnx(g, [amy, amy8, thorsten]);
    expect(g[0].entries.map((e) => e.title)).toEqual(["Kitten TTS", "Piper"]);
    const piper = g[0].entries[1];
    expect(piper.tags).toEqual(["onnx"]);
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

describe("pickers", () => {
  const all = [nano, micro, mini, amy, amy8, thorsten];
  it("picks among the engines of the family only", () => {
    expect(familyEngines(all, amy).map((e) => e.package)).toEqual([amy.package, amy8.package, thorsten.package]);
    expect(familyEngines(all, micro).map((e) => e.package)).toEqual([nano.package, micro.package, mini.package]);
    expect(familyEngines([kitten], kitten)).toEqual([]);
  });

  it("picks the Kitten size in the order of the sizes, the pinned nano with the catalog ones", () => {
    const p = pickers(familyEngines(all, micro), micro);
    expect(p.voiceLabel).toBe("Size");
    expect(p.languages).toEqual(["en"]);
    expect(p.voices).toEqual(["nano 0.8", "micro 0.8", "mini 0.8"]);
    expect(p.precisions).toEqual(["default"]);
    expect(p.pick("en", "nano 0.8")?.package).toBe(nano.package);
    expect(p.pick("en", "mini 0.8", "int8")?.package).toBe(mini.package);
  });

  it("calls the second picker Model voice for Piper", () => {
    expect(pickers(familyEngines(all, amy), amy).voiceLabel).toBe("Model voice");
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

describe("pickers of models named alike", () => {
  it("tells them apart by their archives, so both can be picked", () => {
    const a = user("onnx:vits-zh-aishell3", "VITS zh, aishell3", "vits", "zh");
    const b = user("onnx:vits-icefall-zh-aishell3", "VITS zh, aishell3", "vits", "zh");
    const p = pickers([a, b], b);
    expect(p.voices).toEqual(["vits-icefall-zh-aishell3", "vits-zh-aishell3"]);
    expect(p.voice).toBe("vits-icefall-zh-aishell3");
    expect(p.pick("zh", "vits-zh-aishell3")?.package).toBe(a.package);
  });
});

describe("models that are not speech", () => {
  const shaped = (pkg: string, name: string, family: string, shape: OnnxShape): OnnxEngine => ({
    ...user(pkg, name, family, "en"),
    shape,
  });
  const asr = { ...engine("tts_webui_onnx.kitten_asr_small_enhanced", "Kitten-ASR Small Enhanced (ONNX int8)", true), family: "asr-kitten", shape: "transcribe" as const };

  it("go in the group of what they do, opening the page of their shape with the model chosen", () => {
    const g = groups();
    addOnnx(g, [
      asr,
      shaped("onnx:silero", "Silero VAD", "silero", "analyze"),
      shaped("onnx:punct", "Punct", "punct", "punctuate"),
      shaped("onnx:uvr", "UVR", "uvr", "process"),
    ]);
    const hrefs = (id: string) => g.find((x) => x.id === id)?.entries.map((e) => e.href);
    expect(hrefs("speech-to-text")).toEqual([
      "/onnx-transcribe?model=tts_webui_onnx.kitten_asr_small_enhanced",
      "/onnx-analyze?model=onnx%3Asilero",
      "/onnx-punctuate?model=onnx%3Apunct",
    ]);
    expect(hrefs("audio-conversion")).toEqual(["/onnx-process?model=onnx%3Auvr"]);
    expect(hrefs("text-to-speech")).toEqual(["/x/Kitten TTS"]);
  });

  it("go where their family says when the task is not their shape's (audio to MIDI)", () => {
    const g = groups();
    addOnnx(g, [{ ...engine("tts_webui_onnx.basic_pitch", "Basic Pitch (audio to MIDI)", true), family: "basic-pitch", shape: "analyze" }]);
    expect(g.find((x) => x.id === "audio-conversion")?.entries.map((e) => e.href)).toEqual(["/onnx-analyze?model=tts_webui_onnx.basic_pitch"]);
    expect(g.find((x) => x.id === "speech-to-text")).toBeUndefined();
  });

  it("keep their own name when alone in their family", () => {
    expect(onnxBuilds([asr])[0]).toMatchObject({ title: "Kitten-ASR Small Enhanced", task: "asr", variant: { label: ONNX_REACT } });
  });

  it("fold by family only with models of the same shape", () => {
    const builds = onnxBuilds([
      shaped("onnx:nemo-a", "NeMo a", "nemo", "transcribe"),
      shaped("onnx:nemo-b", "NeMo b", "nemo", "transcribe"),
      user("onnx:nemo-voice", "NeMo voice", "nemo", "en"),
    ]);
    expect(builds.map((b) => b.ids)).toEqual([["onnx:nemo-a", "onnx:nemo-b"], ["onnx:nemo-voice"]]);
    expect(builds[0]).toMatchObject({ title: "NeMo", description: "2 models", task: "asr", variant: { href: "/onnx-transcribe?model=onnx%3Anemo-a" } });
    expect(builds[1].task).toBeUndefined();
  });

  it("join the Python entry they are a build of", () => {
    const g: MergedGroup[] = [{ id: "speech-to-text", title: "Speech-to-Text", entries: [entry("Whisper", "tts_webui_extension.whisper")] }];
    addOnnx(g, [{ ...shaped("onnx:whisper-tiny", "Whisper tiny", "whisper", "transcribe"), build_of: "tts_webui_extension.whisper" }]);
    expect(g[0].entries).toHaveLength(1);
    expect(g[0].entries[0].variants[1]).toMatchObject({ label: "ONNX · Whisper tiny", href: "/onnx-transcribe?model=onnx%3Awhisper-tiny" });
  });
});
