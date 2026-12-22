import { describe, expect, it } from "vitest";
import type { Ext } from "../../launcher/extensions";
import type { Extension } from "../../../catalog/types";
import type { Family } from "../../../data/families";
import { buildItems, countBy, defaultBuild, discoveryOrder, filterItems, frontCards, isHad, withAbout, type AudioCppListed, type Filters } from "./items";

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
const all: Filters = { query: "", category: "", runtime: "", onlyNew: false, installed: false };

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
    expect(filterItems(items, { ...all, installed: true }).map((i) => i.key)).toEqual(["bark"]);
    const counts = countBy(items, { ...all, category: "text-to-speech" }, "category");
    expect(counts.get("audio-music-generation")).toBe(1);
  });

  it("links cards to their About pages, and adds a card for a page that has nothing to install", () => {
    const family = (id: string, over: Partial<Family> = {}): Family => ({
      id,
      title: id.toUpperCase(),
      group: "text-to-speech",
      variants: [],
      library: true,
      ...over,
    });
    const families = [
      family("bypkg", { variants: [{ id: "python-engine", label: "", href: "", pkg: "p.one" }], aboutAlso: ["inside"] }),
      family("inside"),
      family("bygroup", { groups: ["other-group"] }),
      family("nowhere"),
    ];
    const models = [model("g1", "other-group")];
    const cards = buildItems([ext({ package_name: "p.one" }), gguf("g1"), ext({ package_name: "plain" })], models, null, null);
    const items = withAbout(cards, models, families);
    expect(items.map((i) => [i.key, i.about?.map((a) => a.id) ?? []])).toEqual([
      ["p.one", ["bypkg", "inside"]],
      ["audiocpp-group:other-group:text-to-speech", ["bygroup"]],
      ["plain", []],
      ["about:nowhere", ["nowhere"]],
    ]);
    const only = items[3];
    expect([only.name, only.runtime, only.category, isHad(only)]).toEqual(["NOWHERE", "", "text-to-speech", false]);
    const ordered = discoveryOrder([only, ...items.slice(0, 3)]);
    expect(ordered[ordered.length - 1]).toBe(only);
    expect(filterItems(items, { ...all, query: "nowhere" })).toEqual([only]);
    expect(filterItems(items, { ...all, query: "inside" }).map((i) => i.key)).toEqual(["p.one"]);
    expect(filterItems(items, { ...all, runtime: "Python" })).not.toContain(only);
    expect(filterItems(items, { ...all, onlyNew: true })).toContain(only);
    expect(filterItems(items, { ...all, installed: true })).not.toContain(only);
    expect(countBy(items, all, "category").get("text-to-speech")).toBe(4);
    expect(frontCards(items, 1).map((i) => i.key)).toEqual(["p.one", "about:nowhere"]);
    // while the audio.cpp list is unknown, nothing is added
    expect(withAbout([], null, families)).toEqual([]);
  });

  it("joins the extension catalog onto the list, and adds what only the catalog has", () => {
    const x = (package_name: string, over: Partial<Extension> = {}): Extension => ({
      package_name,
      name: package_name,
      requirements: "",
      description: "",
      extension_type: "interface",
      extension_class: "text-to-speech",
      author: "",
      extension_author: "",
      license: "",
      website: "",
      extension_website: "",
      extension_platform_version: "",
      ...over,
    });
    const items = buildItems([ext({ package_name: "have", installed: true })], null, null, null, [x("have", { author: "Ann" }), x("only_cat", { name: "Only cat" }), x("cat_in", { installed: true })]);
    expect(items.map((i) => [i.key, !!i.catalogOnly, i.info?.author ?? ""])).toEqual([
      ["have", false, "Ann"],
      ["only_cat", true, ""],
      ["cat_in", true, ""],
    ]);
    expect(items.map(isHad)).toEqual([true, false, true]);
    expect(filterItems(items, { ...all, query: "ann" }).map((i) => i.key)).toEqual(["have"]);
    expect(filterItems(items, { ...all, installed: true }).map((i) => i.key)).toEqual(["have", "cat_in"]);
  });

  it("gives BlueTTS, which nothing installs, a card, and Bark, which an extension runs, none of its own", () => {
    const keys = withAbout(buildItems([ext({ package_name: "tts_webui_extension.bark" })], [], null, null), []).map((i) => i.key);
    expect(keys).toContain("about:bluetts");
    expect(keys).not.toContain("about:bark");
  });
});
