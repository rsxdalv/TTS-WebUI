import React from "react";
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { SchemaView } from "../schema-ui/SchemaView";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

// The server render is the first paint: the page's declared state, one tab at a time. It catches a tag the renderer cannot draw.
const dir = path.join(__dirname, "..", "..", "examples", "ext-page-bark-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: `/ext-page/files/${record.id}/page.json`, pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };
const built = await buildPage(path.join(dir, "page.tsx"), { trust: "untrusted" });
const prepared = prepareExtPage(entry, built.page, undefined);

const draw = (tab: string) => {
  if (!prepared.ok) throw new Error(prepared.reasons.join("; "));
  const page = { ...built.page, state: { ...built.page.state, tab } };
  return renderToStaticMarkup(<SchemaView json={page} options={prepared.options} />);
};

describe("the Bark page, drawn", () => {
  it("draws each tab with its own controls and is not rejected", () => {
    const expected: Record<string, string[]> = {
      generate: ["History Prompt Semantic", "Prompt type", "Text temperature", "Burn In Prompt", "Play as Audio"],
      voice: ["Tokenizer", "Generate Bark Voice", "Result voice file name"],
      voices: ["No voices saved yet"],
      settings: ["Text generation:", "Coarse-to-fine inference:", "Load the saved settings", "Changes will be automatically saved"],
    };
    for (const [tab, texts] of Object.entries(expected)) {
      const out = draw(tab);
      expect(out, tab).not.toContain("page-rejected");
      for (const t of texts) expect(out, `${tab}: ${t}`).toContain(t);
    }
  });
});
