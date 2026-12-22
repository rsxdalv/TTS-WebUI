import { describe, expect, it } from "vitest";
import { encodeWavChannels, onnxModelHref, onnxOptionFields, onnxOptions } from "./onnxRun";
import { isSpeech, onnxShapeHref, type OnnxEngine } from "./onnxEngines";

describe("onnx run", () => {
  it("interleaves two channels into a PCM WAV", () => {
    const wav = encodeWavChannels([new Float32Array([1, 0]), new Float32Array([-1, 0])], 44100);
    const v = new DataView(wav.buffer);
    expect(wav.length).toBe(44 + 8);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(44100);
    expect(v.getInt16(44, true)).toBe(32767);
    expect(v.getInt16(46, true)).toBe(-32768);
  });

  it("treats an engine without a shape as speech and links the others to their page", () => {
    expect(isSpeech({} as OnnxEngine)).toBe(true);
    expect(isSpeech({ shape: "transcribe" } as OnnxEngine)).toBe(false);
    expect(onnxShapeHref("transcribe", "onnx:whisper")).toBe("/onnx-transcribe?model=onnx%3Awhisper");
  });

  it("offers the options of a model's kind and sends only the filled ones", () => {
    const fields = onnxOptionFields({ kind: "whisper", package: "onnx:whisper", options: ["language", "task"] });
    expect(fields.map((f) => f.type)).toEqual(["text", "choice"]);
    expect(onnxOptions(fields, { language: " de ", task: "", other: "x" })).toEqual({ language: "de" });
    expect(onnxOptions(fields, {})).toBeUndefined();
    const nemo = { kind: "nemo", options: ["language", "target_language"] };
    expect(onnxOptionFields({ ...nemo, package: "onnx:sherpa-onnx-nemo-ctc-en" })).toEqual([]);
    expect(onnxOptionFields({ ...nemo, package: "onnx:sherpa-onnx-nemo-canary-180m" })).toHaveLength(2);
  });

  it("has a number field for each Basic Pitch option", () => {
    const options = ["onset_threshold", "frame_threshold", "minimum_note_length", "minimum_frequency", "maximum_frequency"];
    const fields = onnxOptionFields({ kind: "basic-pitch", package: "tts_webui_onnx.basic_pitch", options });
    expect(fields.map((f) => [f.name, f.type])).toEqual(options.map((o) => [o, "number"]));
    expect(fields.every((f) => f.label !== f.name)).toBe(true);
  });

  it("links an installed model to the page of its shape", () => {
    expect(onnxModelHref({ package: "onnx:piper" } as OnnxEngine)).toBe("/onnx/onnx%3Apiper");
    expect(onnxModelHref({ package: "onnx:vad", shape: "analyze" } as OnnxEngine)).toBe("/onnx-analyze?model=onnx%3Avad");
  });
});
