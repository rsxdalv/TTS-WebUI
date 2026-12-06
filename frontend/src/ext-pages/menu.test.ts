// @vitest-environment node
import { describe, expect, it } from "vitest";
import { withExtPages } from "../ext-host/menu";
import { extPageHref, navPagesFromManifest } from "./menu";

const routes = [
  { href: "/", text: "Home" },
  { href: "/text-to-speech", text: "Text-to-Speech", subroutes: [{ href: "/react/text-to-speech/kokoro", text: "Kokoro" }] },
  { href: "/tools", text: "Tools", subroutes: [{ href: "/tools/model-downloader", text: "Model Downloader" }] },
];
const topLevel = routes.map((r) => r.text);
const placed = (entries: Parameters<typeof navPagesFromManifest>[0], r = routes) => withExtPages(r as any, navPagesFromManifest(entries, topLevel));

describe("extension pages in the sidebar", () => {
  it("puts a page in its category, tagged like the other providers", () => {
    const out = placed([{ id: "audiocpp-tts", name: "audio.cpp text to speech", nav: { group: "Text-to-Speech" } }]);
    const tts = out.find((r) => r.text === "Text-to-Speech")!;
    expect(tts.subroutes!.map((s) => [s.text, s.href])).toEqual([
      ["Kokoro", "/react/text-to-speech/kokoro"],
      ["Extension · audio.cpp text to speech", "/react/ext-page/audiocpp-tts"],
    ]);
    expect(out.find((r) => r.text === "Tools")!.subroutes).toHaveLength(1); // not duplicated elsewhere
    expect(out).toHaveLength(routes.length); // no loose top-level entry
  });

  it("gives a page an engine carries no entry of its own: it is that engine's Bundled view", () => {
    const out = placed([
      { id: "tortoise-tts", name: "Tortoise TTS", nav: { group: "Text-to-Speech" }, bundled: true },
      { id: "audiocpp-tts", name: "audio.cpp", nav: { group: "Text-to-Speech" } },
    ]);
    expect(out.find((r) => r.text === "Text-to-Speech")!.subroutes!.map((s) => s.text)).toEqual(["Kokoro", "Extension · audio.cpp"]);
  });

  it("puts a page that names no category, or one the menu lacks, under Tools", () => {
    const out = placed([
      { id: "plain", name: "Plain" },
      { id: "odd", name: "Odd", nav: { group: "No Such Category" } },
      { id: "nogroup", name: "Empty group", nav: {} },
    ]);
    expect(out.find((r) => r.text === "Tools")!.subroutes!.map((s) => s.text)).toEqual(["Model Downloader", "Extension · Plain", "Extension · Odd", "Extension · Empty group"]);
    expect(out.find((r) => r.text === "Text-to-Speech")!.subroutes).toHaveLength(1);
  });

  it("uses the id when the record has no name, and escapes it in the address", () => {
    const [p] = navPagesFromManifest([{ id: "a.b" }], topLevel);
    expect(p.nav!.label).toBe("Extension · a.b");
    expect(extPageHref("a b")).toBe("/react/ext-page/a%20b");
  });

  it("adds nothing when none are installed", () => {
    expect(placed([])).toEqual(routes);
  });
});
