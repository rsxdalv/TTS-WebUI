import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CatalogBrowser } from "./CatalogBrowser";
import type { Extension } from "../types";

const entry = (over: Partial<Extension>): Extension => ({
  package_name: "tts_webui_extension.kokoro",
  name: "Kokoro",
  requirements: "git+https://example.com/kokoro",
  description: "Fast, small TTS",
  extension_type: "interface",
  extension_class: "text-to-speech",
  author: "hexgrad",
  extension_author: "rsxdalv",
  license: "MIT",
  website: "",
  extension_website: "",
  extension_platform_version: "0.0.1",
  ...over,
});

const noop = () => undefined;
const props = {
  entries: [entry({})],
  featured: [] as Extension[],
  query: "",
  onQuery: noop,
  category: "all",
  onCategory: noop,
  view: "grid" as const,
  onView: noop,
  hideBuiltins: true,
  onHideBuiltins: noop,
  selected: null,
  onSelect: noop,
  onInstall: noop,
};

const html = (over: Partial<Parameters<typeof CatalogBrowser>[0]> = {}) =>
  renderToStaticMarkup(<CatalogBrowser {...props} {...over} />);

describe("CatalogBrowser", () => {
  it("draws a card with the name, description, author, category and the count", () => {
    const h = html();
    expect(h).toContain("Kokoro");
    expect(h).toContain("Fast, small TTS");
    expect(h).toContain("by rsxdalv");
    expect(h).toContain("Text-to-Speech");
    expect(h).toMatch(/1 extension(?!s)/);
  });

  it("marks an installed entry and a native one", () => {
    const h = html({ entries: [entry({ installed: true, proxy: "native", recommended: true })] });
    expect(h).toContain("Installed");
    expect(h).toContain("Runs in its own environment");
    expect(h).toContain("Recommended");
  });

  it("shows the featured row only with no search and the All tab", () => {
    const featured = [entry({ package_name: "f", name: "Featured One", featured: true })];
    expect(html({ featured })).toContain("Featured One");
    expect(html({ featured, query: "kok" })).not.toContain("Featured One");
    expect(html({ featured, category: "tools" })).not.toContain("Featured One");
  });

  it("says why the list is empty", () => {
    expect(html({ entries: [], query: "zzz" })).toContain("Nothing matches");
    expect(html({ entries: [], category: "tools" })).toContain("Nothing in this category.");
    // while loading or after an error the empty note would be a lie
    expect(html({ entries: [], loading: true })).not.toContain("catalog-empty");
    expect(html({ entries: [], error: "HTTP 404" })).toContain("HTTP 404");
    expect(html({ entries: [], error: "HTTP 404" })).not.toContain("catalog-empty");
  });

  it("lists the broken entries apart, collapsed", () => {
    const h = html({ broken: [entry({ package_name: "b", name: "Broken One" })] });
    expect(h).toContain("Known not to work (1)");
    expect(h).toContain("Broken One");
    expect(h).not.toContain("<details open");
  });

  it("has a tab for every category and marks the chosen one", () => {
    const h = html({ category: "tools" });
    expect(h).toContain("All Extensions");
    expect(h).toContain("Decorators");
    expect(h).toMatch(/aria-selected="true"[^>]*>Tools</);
  });
});
