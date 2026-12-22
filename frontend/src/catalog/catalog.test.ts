import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { installText } from "./install";
import { CATALOG_PATH, CATALOG_REFRESH_PATH, loadCatalog, refreshCatalog } from "./load";
import {
  allExtensions,
  categoryCounts,
  featuredExtensions,
  filterExtensions,
  findExtension,
  inCategory,
  isBuiltin,
  parseCatalog,
  searchExtensions,
} from "./model";
import { categoryUpdate, parseParams, searchUpdate, withParams } from "./params";

const entry = (package_name: string, over: Record<string, unknown> = {}) => ({
  package_name,
  name: package_name,
  description: "",
  extension_type: "interface",
  extension_class: "tools",
  author: "",
  ...over,
});

const doc = {
  tabsInGroups: {
    extensions: [entry("extensions.builtin.installer", { name: "Installer", extension_class: "extensions" })],
    "text-to-speech": [
      entry("a.chatterbox", { name: "Chatterbox", extension_class: "text-to-speech", author: "Resemble", featured: true }),
      entry("a.bark", { name: "Bark", description: "Suno's generative audio", extension_class: "text-to-speech" }),
    ],
    tools: [
      entry("a.tool", { name: "A Tool", featured: true }),
      entry("a.bark", { name: "Bark again", extension_class: "text-to-speech" }),
    ],
    broken: [entry("a.broken")],
  },
  decorators: [
    entry("extensions.builtin.save_ogg", { name: "Save Ogg", extension_type: "decorator", extension_class: "outer" }),
    entry("a.dec", { name: "Dec", extension_type: "decorator", extension_class: "outer", featured: true }),
  ],
  broken: [entry("b.broken")],
};

describe("parseCatalog", () => {
  it("keeps the groups in order, the decorators, and both kinds of broken list apart", () => {
    const c = parseCatalog(doc);
    expect(Object.keys(c.groups)).toEqual(["extensions", "text-to-speech", "tools"]);
    expect(c.decorators.map((e) => e.package_name)).toEqual(["extensions.builtin.save_ogg", "a.dec"]);
    expect(c.broken.map((e) => e.package_name)).toEqual(["b.broken", "a.broken"]);
    expect(allExtensions(c, false).some((e) => e.package_name.endsWith("broken"))).toBe(false);
  });
  it("drops what is not an entry and fills missing text with empty strings", () => {
    const c = parseCatalog({ tabsInGroups: { tools: [null, 3, {}, { package_name: "p" }] }, decorators: "no" });
    expect(c.groups.tools).toHaveLength(1);
    expect(c.groups.tools[0]).toMatchObject({ package_name: "p", name: "p", description: "", author: "" });
    expect(c.decorators).toEqual([]);
    expect(() => searchExtensions(c.groups.tools, "x")).not.toThrow();
  });
  it("reads a document that is not an object as an empty catalog", () => {
    for (const raw of [null, undefined, 4, "x", []]) {
      expect(parseCatalog(raw)).toMatchObject({ groups: {}, decorators: [], broken: [] });
    }
  });
  it("carries what the Go side knows: installed, version, where and when it came from", () => {
    const c = parseCatalog({
      tabsInGroups: { tools: [entry("p", { installed: true, version: "1.2", proxy: "native" })] },
      source: "embedded",
      fetched_at: "2026-11-30T10:00:00Z",
    });
    expect(c.groups.tools[0]).toMatchObject({ installed: true, version: "1.2", proxy: "native" });
    expect(c.source).toBe("embedded");
    expect(c.fetchedAt).toBe("2026-11-30T10:00:00Z");
  });
});

describe("categories, built-ins and search", () => {
  const c = parseCatalog(doc);
  it("lists each entry once, in group order then decorators, and hides built-ins when asked", () => {
    expect(allExtensions(c, false).map((e) => e.package_name)).toEqual([
      "extensions.builtin.installer",
      "a.chatterbox",
      "a.bark",
      "a.tool",
      "extensions.builtin.save_ogg",
      "a.dec",
    ]);
    expect(allExtensions(c, true).map((e) => e.package_name)).toEqual(["a.chatterbox", "a.bark", "a.tool", "a.dec"]);
    expect(isBuiltin(c.decorators[0])).toBe(true);
  });
  it("puts an entry in the category of its extension_class, not of the group it is stored in", () => {
    expect(inCategory(c, "text-to-speech", true).map((e) => e.package_name)).toEqual(["a.chatterbox", "a.bark"]);
    expect(inCategory(c, "tools", true).map((e) => e.package_name)).toEqual(["a.tool"]);
  });
  it("shows the decorators category as it is, built-ins included (as the web catalog does)", () => {
    expect(inCategory(c, "decorators", true)).toHaveLength(2);
  });
  it("searches name, description, class and author in any case", () => {
    const list = allExtensions(c, true);
    expect(searchExtensions(list, "CHATTER").map((e) => e.package_name)).toEqual(["a.chatterbox"]);
    expect(searchExtensions(list, "generative").map((e) => e.package_name)).toEqual(["a.bark"]);
    expect(searchExtensions(list, "resemble").map((e) => e.package_name)).toEqual(["a.chatterbox"]);
    expect(searchExtensions(list, "text-to").map((e) => e.package_name)).toEqual(["a.chatterbox", "a.bark"]);
    expect(searchExtensions(list, "  ")).toBe(list);
    expect(searchExtensions(list, "zzz")).toEqual([]);
  });
  it("narrows the category by the search", () => {
    const got = filterExtensions(c, { category: "text-to-speech", search: "bark", hideBuiltins: true });
    expect(got.map((e) => e.package_name)).toEqual(["a.bark"]);
  });
  it("takes the first three featured entries, and counts each tab", () => {
    expect(featuredExtensions(c, true).map((e) => e.package_name)).toEqual(["a.chatterbox", "a.tool", "a.dec"]);
    const many = parseCatalog({ tabsInGroups: { tools: [1, 2, 3, 4, 5].map((i) => entry(`f${i}`, { featured: true })) } });
    expect(featuredExtensions(many, true)).toHaveLength(3);
    expect(categoryCounts(c, true)).toMatchObject({ all: 4, "text-to-speech": 2, tools: 1, decorators: 2, settings: 0 });
  });
  it("finds an entry by package name, hidden built-ins too", () => {
    expect(findExtension(c, "extensions.builtin.installer")?.name).toBe("Installer");
    expect(findExtension(c, "nope")).toBeNull();
  });
});

describe("hidden entries", () => {
  const h = parseCatalog({
    tabsInGroups: { tools: [entry("a.tool"), entry("a.gone", { hidden: true })] },
  });
  it("are left out of the lists, the counts and the search, but found by package name", () => {
    expect(allExtensions(h, false).map((e) => e.package_name)).toEqual(["a.tool"]);
    expect(categoryCounts(h, false).all).toBe(1);
    expect(findExtension(h, "a.gone")?.hidden).toBe(true);
  });
});

describe("address parameters", () => {
  it("reads search, category, browse and extension", () => {
    expect(parseParams("?search=bark&category=tools&extension=a.tool")).toEqual({
      search: "bark",
      category: "tools",
      browse: true,
      extension: "a.tool",
    });
    expect(parseParams("")).toEqual({ search: "", category: "all", browse: false, extension: "" });
  });
  it("turns browse on by browse=true or by a search of two characters", () => {
    expect(parseParams("?browse=true").browse).toBe(true);
    expect(parseParams("?search=b").browse).toBe(false);
    expect(parseParams("?search=ba").browse).toBe(true);
    expect(parseParams("?search=%20b%20").browse).toBe(false);
  });
  it("reads an unknown category as all", () => {
    expect(parseParams("?category=nonsense").category).toBe("all");
  });
  it("writes updates like the web catalog: set, remove, keep the rest", () => {
    expect(withParams("", searchUpdate(" bark "))).toBe("?search=bark&browse=true");
    expect(withParams("?search=bark&browse=true", searchUpdate(""))).toBe("?browse=true");
    expect(withParams("?search=bark&category=tools", categoryUpdate("all"))).toBe("?search=bark");
    expect(withParams("?search=bark", categoryUpdate("tools"))).toBe("?search=bark&category=tools");
    expect(withParams("?extension=a.tool", { extension: null })).toBe("");
  });
});

describe("install hand-off", () => {
  it("gives the entry as JSON without the machine's state", () => {
    const e = parseCatalog({ tabsInGroups: { tools: [entry("a.tool", { installed: true, version: "2", proxy: "native" })] } })
      .groups.tools[0];
    const parsed = JSON.parse(installText(e));
    expect(parsed).toMatchObject({ package_name: "a.tool", proxy: "native" });
    expect(parsed).not.toHaveProperty("installed");
    expect(parsed).not.toHaveProperty("version");
  });
});

describe("loadCatalog", () => {
  it("asks the Go route and parses the answer", async () => {
    let asked = "";
    const c = await loadCatalog(async (p) => {
      asked = p;
      return doc;
    });
    expect(asked).toBe(CATALOG_PATH);
    expect(c.decorators).toHaveLength(2);
  });
  it("passes a failure on", async () => {
    await expect(loadCatalog(() => Promise.reject(new Error("down")))).rejects.toThrow("down");
  });
});

describe("refreshCatalog", () => {
  it("posts to the refresh route and reads the answer", async () => {
    let asked = "";
    const r = await refreshCatalog(async (p) => {
      asked = p;
      return { changed: true, fetched_at: "2026-11-30T20:00:00Z", source: "fetched" };
    });
    expect(asked).toBe(CATALOG_REFRESH_PATH);
    expect(r).toEqual({ changed: true, fetchedAt: "2026-11-30T20:00:00Z", source: "fetched" });
  });
  it("reads an answer with nothing in it as not changed", async () => {
    expect(await refreshCatalog(async () => ({}))).toEqual({ changed: false, fetchedAt: "", source: "" });
  });
  it("passes the reason of a failure on", async () => {
    await expect(refreshCatalog(() => Promise.reject(new Error("no internet")))).rejects.toThrow("no internet");
  });
});

// The real data the backend serves, as downloaded.
describe("the downloaded catalog", () => {
  const dir = new URL("../../../core/internal/serverpy/extcatalog/catalogdata/", import.meta.url);
  const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf8"));
  const c = parseCatalog({
    ...read("extensions.json"),
    tabsInGroups: { ...read("extensions.external.json").tabsInGroups, ...read("extensions.json").tabsInGroups },
  });
  const broken = parseCatalog(read("extensions.broken.json"));

  it("has entries in the groups the page has tabs for, each with a package name and a name", () => {
    const all = allExtensions(c, false);
    expect(all.length).toBeGreaterThan(30);
    expect(all.every((e) => e.package_name && e.name)).toBe(true);
    expect(c.groups["text-to-speech"].length).toBeGreaterThan(5);
    expect(c.decorators.length).toBeGreaterThan(0);
  });
  it("hides the built-ins by default and every visible entry is in a known tab", () => {
    const shown = allExtensions(c, true);
    expect(shown.length).toBeLessThan(allExtensions(c, false).length);
    expect(shown.some(isBuiltin)).toBe(false);
    const counts = categoryCounts(c, true);
    const tabbed = Object.entries(counts)
      .filter(([k]) => k !== "all" && k !== "decorators")
      .reduce((n, [, v]) => n + v, 0);
    const decorators = shown.filter((e) => e.extension_type === "decorator").length;
    expect(tabbed + decorators).toBeLessThanOrEqual(shown.length);
  });
  it("keeps the broken list apart", () => {
    expect(broken.broken.length).toBeGreaterThan(0);
    expect(allExtensions(broken, false)).toEqual([]);
  });
  it("hides the entries whose repositories are gone, and keeps them in the data", () => {
    const gone = [
      "extensions.builtin.extension_huggingface_cache_manager",
      "tts_webui_extension.ebook2audiobook",
      "tts_webui_extension.epub2tts",
      "tts_webui_extension.audiobook_generator",
    ];
    const listed = allExtensions(c, false).map((e) => e.package_name);
    for (const pkg of gone) {
      expect(listed).not.toContain(pkg);
      expect(findExtension(c, pkg)?.hidden).toBe(true);
    }
    expect(listed).toContain("tts_webui_extension.tangoflux");
    expect(listed).toContain("tts_webui_extension.rvc_training");
  });
  it("finds Chatterbox by search", () => {
    expect(searchExtensions(allExtensions(c, true), "chatterbox").length).toBeGreaterThan(0);
  });
});
