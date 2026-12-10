import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { FAMILIES } from "../data/families";
import { MODEL_GROUPS } from "../data/models";
import type { AudioCppModel } from "../functions/audioCppModels";
import { auxOf, mergeModelsAndEngines } from "../functions/merged";
import { clearAboutCache, fetchAbout, MAX_ABOUT_BYTES } from "./library";
import { parseAbout } from "./schema";
import { SpaceDemo } from "./SpaceDemo";

const LIB = path.join(__dirname, "..", "..", "public", "about-library");
const good = () => JSON.parse(fs.readFileSync(path.join(LIB, "bark.json"), "utf8"));
const reply = (body: unknown, status = 200) =>
  (async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("parseAbout", () => {
  it("takes the Bark file and keeps only the known keys", () => {
    const r = parseAbout({ ...good(), extra: "x" }, "bark");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(Object.keys(r.about).sort()).toEqual(["caution", "facts", "links", "summary", "tagline"]);
      expect(r.about.links.map((l) => l.kind)).toContain("voices");
    }
  });

  it.each([
    ["a link that is not https", (d: any) => (d.links[0].href = "http://example.com/")],
    ["a javascript: link", (d: any) => (d.links[0].href = "javascript:alert(1)")],
    ["a link with a password", (d: any) => (d.links[0].href = "https://u:p@example.com/")],
    ["a kind that does not exist", (d: any) => (d.links[0].kind = "video")],
    ["another version", (d: any) => (d.version = 2)],
    ["another family", (d: any) => (d.family = "kokoro")],
    ["no summary", (d: any) => delete d.summary],
    ["too many facts", (d: any) => (d.facts = Array.from({ length: 13 }, (_, i) => `f${i}`))],
    ["an empty label", (d: any) => (d.links[1].label = "  ")],
  ])("refuses %s, naming the fault", (_name, change) => {
    const d = good();
    change(d);
    const r = parseAbout(d, "bark");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(5);
  });

  it("refuses what is not an object", () => {
    for (const v of [null, [], "x", 3]) expect(parseAbout(v, "bark").ok).toBe(false);
  });
});

describe("an embedded demo", () => {
  const embed = { label: "Demo", src: "https://someone-demo.hf.space/" };

  it("takes a Hugging Face Space", () => {
    expect(parseAbout({ ...good(), embed }, "bark")).toMatchObject({ ok: true, about: { embed } });
  });

  it.each([
    "http://someone-demo.hf.space/",
    "https://hf.space/",
    "https://huggingface.co/spaces/someone/demo",
    "https://someone-demo.hf.space.example.com/",
    "https://someone-demohf.space/",
    "https://u:p@someone-demo.hf.space/",
    "https://someone-demo.hf.space:8443/",
    "https://example.com/@someone-demo.hf.space/",
    "javascript:alert(1)",
  ])("refuses %s", (src) => {
    expect(parseAbout({ ...good(), embed: { ...embed, src } }, "bark")).toMatchObject({ ok: false, error: expect.stringContaining("embed") });
  });

  it("makes no frame, so asks nothing of Hugging Face, before the user does", () => {
    const html = renderToStaticMarkup(createElement(SpaceDemo, { embed }));
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("hf.space");
    expect(html).toContain("is sent there");
  });
});

describe("the library files that ship with the app", () => {
  const files = fs.readdirSync(LIB).filter((f) => f.endsWith(".json"));
  it("has Bark", () => expect(files).toContain("bark.json"));
  it.each(files)("%s is a valid page of a family the app lists with library: true", (f) => {
    const id = f.replace(/\.json$/, "");
    const r = parseAbout(JSON.parse(fs.readFileSync(path.join(LIB, f), "utf8")), id);
    expect(r).toMatchObject({ ok: true });
    expect(FAMILIES.find((x) => x.id === id)?.library).toBe(true);
    expect(fs.statSync(path.join(LIB, f)).size).toBeLessThan(MAX_ABOUT_BYTES);
  });
  it("every family that says library: true has its file", () => {
    for (const f of FAMILIES.filter((x) => x.library)) expect(files).toContain(`${f.id}.json`);
  });
});

describe("fetchAbout", () => {
  beforeEach(clearAboutCache);

  it("asks the library for <family>.json and checks it", async () => {
    let asked = "";
    const f = (async (url: string) => ((asked = url), new Response(JSON.stringify(good())))) as unknown as typeof fetch;
    const r = await fetchAbout("bark", f, "https://library.example/about/");
    expect(asked).toBe("https://library.example/about/bark.json");
    expect(r.ok && r.about.tagline).toContain("text-to-audio");
  });

  it("keeps a good answer for the session and asks again after a bad one", async () => {
    let calls = 0;
    const f = (async () => (calls++, new Response(JSON.stringify(good())))) as unknown as typeof fetch;
    await fetchAbout("bark", f, "/x/");
    await fetchAbout("bark", f, "/x/");
    expect(calls).toBe(1);
    let bad = 0;
    const g = (async () => (bad++, new Response("nope", { status: 500 }))) as unknown as typeof fetch;
    await fetchAbout("bark", g, "/y/");
    await fetchAbout("bark", g, "/y/");
    expect(bad).toBe(2);
  });

  it("says why it has no page, never throws", async () => {
    expect(await fetchAbout("bark", reply("", 404), "/")).toMatchObject({ ok: false, missing: true });
    expect(await fetchAbout("bark", reply("", 503), "/")).toMatchObject({ ok: false, error: expect.stringContaining("503") });
    expect(await fetchAbout("bark", reply("<html>"), "/")).toMatchObject({ ok: false, error: expect.stringContaining("not JSON") });
    expect(await fetchAbout("bark", reply({ ...good(), links: [{ kind: "code", label: "x", href: "http://a/", note: "n" }] }), "/")).toMatchObject({
      ok: false,
      error: expect.stringContaining("https"),
    });
    expect(await fetchAbout("bark", reply({ ...good(), summary: "x".repeat(MAX_ABOUT_BYTES) }), "/")).toMatchObject({ ok: false, error: "the page is too big" });
    const offline = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    expect(await fetchAbout("bark", offline, "/")).toMatchObject({ ok: false, error: expect.stringContaining("could not be reached") });
  });

  it("does not build an address from anything but a family name", async () => {
    for (const id of ["../etc/passwd", "bark/../x", "Bark", "", "a b", "bark.json"]) {
      expect(await fetchAbout(id, reply(good()), "/")).toMatchObject({ ok: false, error: "not a family name" });
    }
  });
});

describe("the families", () => {
  const packages = FAMILIES.flatMap((f) => [...new Set(f.variants.flatMap((v) => v.pkg ?? []))]);
  const groups = FAMILIES.flatMap((f) => [f.id, ...(f.groups ?? [])]);

  it("name each package and each native group once", () => {
    expect(packages).toEqual([...new Set(packages)]);
    expect(groups).toEqual([...new Set(groups)]);
  });

  it("name only packages the catalog or the model list has", () => {
    const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "..", "extensions.json"), "utf8"));
    const known = new Set([
      ...Object.values(catalog.tabsInGroups).flat(),
      ...MODEL_GROUPS.flatMap((g) => g.models),
    ].map((x: any) => x.package_name ?? x.pkg));
    expect(packages.filter((p) => !known.has(p))).toEqual([]);
  });

  it("give a native group under another name the family's page", () => {
    const m: AudioCppModel = { id: "c3", name: "CosyVoice3 (audio.cpp)", installed: true, family: "cosyvoice3", group: "cosyvoice3", group_title: "CosyVoice3" };
    const g = mergeModelsAndEngines([{ id: "text-to-speech", title: "Text-to-Speech", models: [] }], null, [m])[0];
    expect(g.entries[0].about).toEqual({ label: "About CosyVoice", href: "/about/cosyvoice" });
  });
});

describe("Magenta RealTime", () => {
  it("both audio.cpp builds (groups magenta-realtime-2 and -3) get the one family page", () => {
    for (const [id, name] of [["magenta-realtime-3", "Magenta RealTime 3"], ["magenta-realtime-2", "Magenta RealTime 2"]]) {
      const m: AudioCppModel = { id: `${id}-base-q8-0`, name: `${name} Base Q8_0 (audio.cpp)`, installed: true, family: id.replace(/-/g, "_"), group: id, group_title: name, task: "music" };
      const g = mergeModelsAndEngines([{ id: "audio-music-generation", title: "Audio/Music Generation", models: [] }], null, [m]).find((x) => x.id === "audio-music-generation")!;
      expect(g.entries[0].about).toEqual({ label: "About Magenta RealTime", href: "/about/magenta-realtime" });
    }
  });
  it("the page says what was measured and what was not", () => {
    const page = JSON.parse(fs.readFileSync(path.join(LIB, "magenta-realtime.json"), "utf8"));
    expect(page.summary).toContain("3.3 GiB");
    expect(page.summary).toContain("16.9 GiB");
    expect(page.caution).toContain("Nobody listened");
  });
});

describe("who gets the Bark page", () => {
  it("the Python extension's entry links to it", () => {
    expect(auxOf("tts_webui_extension.bark").about).toEqual({ label: "About Bark", href: "/about/bark" });
    const bark = mergeModelsAndEngines(MODEL_GROUPS, null).flatMap((g) => g.entries).find((e) => e.title === "Bark")!;
    expect(bark.about).toEqual({ label: "About Bark", href: "/about/bark" });
  });

  it("a native build with no extension (audio.cpp, group \"bark\") gets the same page", () => {
    const bark: AudioCppModel = { id: "bark-small", name: "Bark Small (audio.cpp)", installed: true, family: "bark", group: "bark", group_title: "Bark" };
    const g = mergeModelsAndEngines([{ id: "text-to-speech", title: "Text-to-Speech", models: [] }], null, [bark]).find((x) => x.id === "text-to-speech")!;
    expect(g.entries).toHaveLength(1);
    expect(g.entries[0]).toMatchObject({ title: "Bark", about: { label: "About Bark", href: "/about/bark" } });
  });
});
