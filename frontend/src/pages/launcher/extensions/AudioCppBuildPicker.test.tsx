import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AudioCppBuildPicker } from "./ExtensionActions";
import type { Ext } from "./types";
import type { ExtensionsStore } from "./useExtensions";

const entry = { package_name: "audiocpp", installed: false } as Ext;
const store = {
  canManage: true,
  installsAudio: () => true,
  audioRow: "vulkan",
  audioRows: [
    { name: "cpu", label: "CPU", approx_mb: 42, detail: "runs on any machine" },
    { name: "vulkan", label: "Vulkan (GPU)", approx_mb: 59 },
    { name: "cuda", label: "CUDA 12.4 (NVIDIA GPU)", approx_mb: 1086 },
  ],
  setAudioRow: () => {},
} as unknown as ExtensionsStore;

describe("AudioCppBuildPicker", () => {
  it("lists the builds the platform reports and selects the one given", () => {
    const html = renderToStaticMarkup(<AudioCppBuildPicker entry={entry} store={store} />);
    expect(html).toContain("CPU (42 MB, runs on any machine)");
    expect(html).toContain("CUDA 12.4 (NVIDIA GPU) (1.1 GB)");
    expect(html).toMatch(/<option value="vulkan" selected="">/);
  });
});
