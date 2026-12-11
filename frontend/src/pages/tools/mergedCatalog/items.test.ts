import { describe, expect, it } from "vitest";
import type { Ext } from "../../launcher/extensions";
import { buildItems, countBy, defaultBuild, discoveryOrder, filterItems, isHad, type AudioCppListed, type Filters } from "./items";

const ext = (over: Partial<Ext> & { package_name: string }): Ext => ({
  name: over.package_name,
  description: "",
  website: "",
  extension_class: "text-to-speech",
  kind: "interface",
  proxy: "native",
  builtin: false,
  installed: false,
  disabled: false,
  can_be_disabled: false,
  requires: ["uv"],
  requirements_state: [],
  ...over,
});

const gguf = (name: string, installed = false) => ext({ package_name: name, extension_class: "audiocpp", requires: ["audiocpp"], installed });
const model = (pkg: string, group?: string): AudioCppListed => ({ id: pkg, name: pkg, installed: false, package: pkg, group, group_title: group && "Kokoro" });
const all: Filters = { query: "", category: "", runtime: "", onlyNew: false };

describe("the merged catalog's list", () => {
  it("leaves platforms out and folds the builds of one audio.cpp model into one card", () => {
    const items = buildItems(
      [ext({ package_name: "uv", kind: "platform" }), gguf("kokoro_q8"), gguf("kokoro_f16", true), gguf("lone")],
      [model("kokoro_q8", "kokoro"), model("kokoro_f16", "kokoro"), model("lone", "lone")],
      null,
      null,
    );
    expect(items.map((i) => [i.name, i.builds.length])).toEqual([
      ["Kokoro", 2],
      ["lone", 1],
    ]);
    expect(isHad(items[0])).toBe(true);
    expect(defaultBuild(items[0])?.package_name).toBe("kokoro_f16");
  });

  it("lists add-ons and installed pages, but not a page that comes with its extension", () => {
    const page = { id: "p", name: "A page", dir: "", ext: {}, permissions: { host: [], logic: [] }, has_logic: false, nav: { group: "Text-to-Speech" } };
    const items = buildItems([], null, [{ id: "a", name: "An add-on", dir: "", entry: "", host_api: 1, build: "" }], [page, { ...page, id: "q", bundled: true }]);
    expect(items.map((i) => [i.runtime, i.category])).toEqual([
      ["Add-ons", "tools"],
      ["Extension pages", "text-to-speech"],
    ]);
  });

  it("puts what you can get first, taking turns between runtimes", () => {
    const items = discoveryOrder(
      buildItems(
        [ext({ package_name: "a_have", installed: true }), ext({ package_name: "b" }), ext({ package_name: "c" }), gguf("z_gguf")],
        [model("z_gguf")],
        null,
        null,
      ).map((i) => ({ ...i, category: "text-to-speech" as const })),
    );
    expect(items.map((i) => i.key)).toEqual(["b", "z_gguf", "c", "a_have"]);
  });

  it("filters by every word, runtime and what you have, and counts each chip without its own filter", () => {
    const items = buildItems(
      [ext({ package_name: "bark", description: "speech and sound", installed: true }), ext({ package_name: "music", extension_class: "audio-music-generation" })],
      null,
      null,
      null,
    );
    expect(filterItems(items, { ...all, query: "sound speech" }).map((i) => i.key)).toEqual(["bark"]);
    expect(filterItems(items, { ...all, onlyNew: true }).map((i) => i.key)).toEqual(["music"]);
    const counts = countBy(items, { ...all, category: "text-to-speech" }, "category");
    expect(counts.get("audio-music-generation")).toBe(1);
  });
});
