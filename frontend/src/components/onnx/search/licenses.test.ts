import { describe, expect, it } from "vitest";
import { licenseInfo, licenseName, licenseOrigin, sourcePage } from "./licenses";

describe("licenseName", () => {
  it("writes the usual name of an id", () => {
    expect(licenseName("apache-2.0")).toBe("Apache 2.0");
    expect(licenseName("cc-by-nc-4.0")).toBe("CC BY-NC 4.0");
    expect(licenseName("cc-by-sa-3.0")).toBe("CC BY-SA 3.0");
    expect(licenseName("other")).toBe("Custom license");
  });

  it("keeps an id it does not know, without a link", () => {
    expect(licenseInfo("llama3")).toEqual({ name: "llama3" });
    expect(licenseName("constructor")).toBe("constructor");
    expect(licenseName("")).toBe("");
  });

  it("links a Creative Commons license and says its terms", () => {
    const l = licenseInfo("cc-by-nc-nd-4.0");
    expect(l.url).toBe("https://creativecommons.org/licenses/by-nc-nd/4.0/");
    expect(l.note).toBe("Credit the author. Non-commercial use only. Do not share changed versions.");
  });
});

describe("sourcePage", () => {
  it("is the model card of a Hugging Face repo", () => {
    expect(sourcePage({ origin: "huggingface", url: "https://huggingface.co/a/b" })).toEqual({
      href: "https://huggingface.co/a/b",
      label: "Model card",
    });
  });

  it("is the release of a sherpa-onnx file, not its download", () => {
    const url = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx";
    expect(sourcePage({ origin: "sherpa-onnx", url })?.href).toBe("https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models");
    expect(sourcePage({ origin: "sherpa-onnx", url: "https://example.com/x.onnx" })).toBeNull();
  });
});

describe("licenseOrigin", () => {
  it("links a model card and words anything else", () => {
    expect(licenseOrigin("https://huggingface.co/a/b")).toEqual({ text: "As tagged on Hugging Face: a/b", href: "https://huggingface.co/a/b" });
    expect(licenseOrigin("this app's pinned model list")).toEqual({ text: "From this app's pinned model list" });
    expect(licenseOrigin(undefined)).toBeNull();
  });
});
