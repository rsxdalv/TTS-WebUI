import { describe, expect, it } from "vitest";
import { defaultModelsLink, pendingModels, splitEngines, totalSize, type DefaultEngine, type DefaultModel } from "./defaultModels";

const model = (size: number, state: DefaultModel["state"], optional = false): DefaultModel => ({
  repo: "org/m",
  size,
  files: 1,
  state,
  optional,
  where: "Hugging Face cache",
});

const engine = (pkg: string, ...models: DefaultModel[]): DefaultEngine => ({ package_name: pkg, name: pkg, models });

describe("pendingModels", () => {
  it("is what is not downloaded yet, without the optional models", () => {
    const e = engine("a", model(1, "downloaded"), model(2, "partial"), model(4, "missing"), model(8, "missing", true));
    expect(totalSize(pendingModels(e))).toBe(6);
  });
});

describe("splitEngines", () => {
  const list = [engine("a"), engine("b"), engine("c")];
  const names = (l: DefaultEngine[]) => l.map((e) => e.package_name).join();

  it("sets the engines that are not installed apart, except the one asked for", () => {
    const { shown, others } = splitEngines(list, { a: { installed: true }, b: { installed: false } }, "c");
    expect(names(shown)).toBe("a,c");
    expect(names(others)).toBe("b");
  });
  it("shows everything while what is installed is unknown", () => {
    expect(names(splitEngines(list, null, "").shown)).toBe("a,b,c");
  });
});

describe("defaultModelsLink", () => {
  it("names the engine", () => {
    expect(defaultModelsLink("tts_webui_extension.bark")).toBe("/tools/model-downloader?engine=tts_webui_extension.bark");
  });
});
