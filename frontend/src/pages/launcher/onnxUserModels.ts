// The models installed from the ONNX searcher, as rows of the Installed page's ONNX group. They are in no catalog
// entry, so /api/ext/list does not have them: the onnx platform lists them (user: true) and removes them.
import { goGetJson, goSendJson } from "../../functions/goData";
import { refreshOnnxEngines, type OnnxEngine } from "../../functions/onnxEngines";

export const getOnnxUserModels = async (): Promise<OnnxEngine[]> =>
  (await goGetJson<OnnxEngine[]>("/api/go-data/onnx/engines")).filter((e) => e.user);

export const removeOnnxModel = async (pkg: string): Promise<void> => {
  await goSendJson("POST", "/api/go-data/onnx/uninstall", { package: pkg });
  refreshOnnxEngines();
};

export const onnxModelRow = (model: OnnxEngine) => ({
  package_name: model.package,
  name: model.name,
  description: [
    "Installed from the ONNX searcher",
    model.language && `language: ${model.language}`,
    model.voices > 0 && `${model.voices} voice${model.voices === 1 ? "" : "s"}`,
    model.license && `license: ${model.license}`,
    !model.platform_ready && (model.detail || "needs the ONNX runtime"),
  ]
    .filter(Boolean)
    .join(" · "),
  website: "",
  extension_class: "",
  kind: "interface" as const,
  proxy: "",
  builtin: false,
  installed: model.installed,
  disabled: false,
  can_be_disabled: false,
  requires: ["onnx"],
  requirements_state: [],
  onnx_model: model,
});
