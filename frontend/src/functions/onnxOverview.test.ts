import { describe, expect, it } from "vitest";
import { familyOpenHref, onnxGroups, onnxShapeGroups } from "./onnxOverview";
import { familyTitle, onnxHref, type OnnxEngine } from "./onnxEngines";

const e = (pkg: string, family: string | undefined, language: string, installed = true): OnnxEngine => ({
  package: pkg,
  name: pkg,
  installed,
  voices: 0,
  language,
  license: "",
  platform_ready: true,
  family,
});

describe("onnxGroups", () => {
  it("groups the models by family, then language, keeping a model that is not installed", () => {
    const g = onnxGroups([
      e("piper-de", "piper", "de_DE"),
      e("nano", "kitten", "en", false),
      e("piper-us-1", "piper", "en_US"),
      e("piper-us-2", "piper", "en_US"),
      e("mini", "kitten", "en"),
    ]);
    expect(g.map((x) => [x.title, x.installed, x.total])).toEqual([
      ["Kitten", 1, 2],
      ["Piper", 3, 3],
    ]);
    expect(g[1].languages.map((l) => [l.language, l.engines.map((x) => x.package)])).toEqual([
      ["de_DE", ["piper-de"]],
      ["en_US", ["piper-us-1", "piper-us-2"]],
    ]);
  });

  it("puts a model without a family last, under Other", () => {
    const g = onnxGroups([e("odd", undefined, ""), e("a", "kitten", "en")]);
    expect(g.map((x) => x.title)).toEqual(["Kitten", "Other"]);
    expect(g[1].languages[0].language).toBe("other");
  });

  it("lists the shapes apart, in order, and links each model to the page that runs it", () => {
    const heard: OnnxEngine = { ...e("onnx:whisper-tiny", "whisper", "en"), shape: "transcribe" };
    const voice = e("onnx:amy", "piper", "en_US");
    const s = onnxShapeGroups([heard, voice]);
    expect(s.map((x) => [x.title, x.groups.map((g) => g.title)])).toEqual([
      ["Speech", ["Piper"]],
      ["Transcribe", ["Whisper"]],
    ]);
    expect(onnxHref(voice)).toBe("/onnx/onnx%3Aamy");
    expect(onnxHref(heard)).toBe("/onnx-transcribe?model=onnx%3Awhisper-tiny");
  });

  it("names the families", () => {
    expect(["piper", "mms", "pocket-tts", "nemo-parakeet", "streaming-zipformer"].map(familyTitle)).toEqual([
      "Piper",
      "MMS",
      "Pocket TTS",
      "NeMo parakeet",
      "Streaming zipformer",
    ]);
  });

  it("opens a family at its installed model, and offers nothing while none is installed", () => {
    const [kitten] = onnxGroups([e("nano", "kitten", "en", false), e("onnx:mini", "kitten", "en")]);
    expect(familyOpenHref(kitten)).toBe("/onnx/onnx%3Amini");
    const [heard] = onnxGroups([{ ...e("onnx:tiny", "whisper", "en"), shape: "transcribe" }]);
    expect(familyOpenHref(heard)).toBe("/onnx-transcribe?model=onnx%3Atiny");
    expect(familyOpenHref(onnxGroups([e("nano", "kitten", "en", false)])[0])).toBeUndefined();
  });

  it("is empty for no models", () => {
    expect(onnxGroups([])).toEqual([]);
  });
});
