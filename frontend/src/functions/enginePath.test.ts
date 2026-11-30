import { describe, expect, it } from "vitest";
import { enginePageHref, enginePkgOf } from "./enginePath";

describe("enginePageHref", () => {
  it("is the name in the path for an extension package, with no dot in it", () => {
    expect(enginePageHref("tts_webui_extension.kitten_tts")).toBe("/tools/engine/kitten_tts");
    expect(enginePageHref("tts_webui_extension.whisper")).toBe("/tools/engine/whisper");
  });
  it("keeps the query for a package that does not fit a path segment", () => {
    expect(enginePageHref("other.pkg")).toBe("/tools/engine?pkg=other.pkg");
    expect(enginePageHref("tts_webui_extension.a.b")).toBe("/tools/engine?pkg=tts_webui_extension.a.b");
    expect(enginePageHref("tts_webui_extension.")).toBe("/tools/engine?pkg=tts_webui_extension.");
    expect(enginePageHref("plain")).toBe("/tools/engine?pkg=plain");
  });
  it("is read back by enginePkgOf, either way", () => {
    for (const pkg of ["tts_webui_extension.kitten_tts", "other.pkg", "plain"]) {
      const href = enginePageHref(pkg);
      const slug = href.startsWith("/tools/engine/") ? href.slice("/tools/engine/".length) : undefined;
      const q = href.includes("?") ? new URLSearchParams(href.split("?")[1]).get("pkg") : null;
      expect(enginePkgOf(slug, q)).toBe(pkg);
    }
  });
  it("says nothing for an address with neither", () => {
    expect(enginePkgOf(undefined, null)).toBe("");
  });
});
