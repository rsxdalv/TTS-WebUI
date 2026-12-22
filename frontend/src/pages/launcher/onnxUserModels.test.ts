import { describe, expect, it } from "vitest";
import type { OnnxEngine } from "../../functions/onnxEngines";
import { platformGroup } from "./ExtensionsView";
import { onnxModelRow } from "./onnxUserModels";

const model: OnnxEngine = {
  package: "onnx:vits-piper-en_US-amy-low",
  name: "Piper en_US, amy, low",
  installed: true,
  voices: 0,
  language: "en_US",
  license: "Apache-2.0",
  platform_ready: true,
  user: true,
};

describe("onnxModelRow", () => {
  it("is an installed row of the ONNX group", () => {
    const row = onnxModelRow(model);
    expect(platformGroup(row)).toBe("ONNX");
    expect(row.installed).toBe(true);
    expect(row.onnx_model).toBe(model);
  });
  it("says what is known, so the page's search finds it", () => {
    expect(onnxModelRow(model).description).toBe("Installed from the ONNX searcher · language: en_US · license: Apache-2.0");
  });
  it("says why a model cannot run", () => {
    expect(onnxModelRow({ ...model, platform_ready: false }).description).toContain("needs the ONNX runtime");
  });
});
