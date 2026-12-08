import { describe, expect, it } from "vitest";
import { encodeWavChannels } from "./onnxRun";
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
});
