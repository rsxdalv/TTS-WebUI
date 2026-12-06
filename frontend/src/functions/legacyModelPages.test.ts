import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MODEL_GROUPS } from "../data/models";
import { enginePkgOfHref } from "./enginePath";
import { LEGACY_MODEL_PAGES, legacyModelPage } from "./legacyModelPages";

describe("the model pages that moved into their extensions", () => {
  it("every old address opens an engine page's Bundled view", () => {
    for (const [from, to] of Object.entries(LEGACY_MODEL_PAGES)) {
      expect(from.startsWith("/react/"), from).toBe(true);
      expect(to.endsWith("?stage=bundled"), to).toBe(true);
      expect(enginePkgOfHref(to), to).not.toBe("");
    }
  });

  it("the app lists no model at an address of its own: each model opens its engine page", () => {
    for (const m of MODEL_GROUPS.flatMap((g) => g.models)) expect(m.href.startsWith("/python/"), m.title).toBe(true);
  });

  it("knows the old address with or without /react, a query string or a trailing slash", () => {
    expect(legacyModelPage("/react/text-to-speech/kokoro")).toBe("/python/kokoro?stage=bundled");
    expect(legacyModelPage("/text-to-speech/kokoro/")).toBe("/python/kokoro?stage=bundled");
    expect(legacyModelPage("/react/audio-conversion/vocos_wav?x=1")).toBe("/python/vocos?stage=bundled");
    expect(legacyModelPage("/react/text-to-speech/bark/vocos_npz")).toBe("/python/vocos?stage=bundled");
    expect(legacyModelPage("/react/text-to-speech/minimax-tts")).toBeNull();
    expect(legacyModelPage("/python/kokoro")).toBeNull();
  });

  it("every old address is a route of the app", () => {
    const routes = fs.readFileSync(path.join(__dirname, "..", "routes.tsx"), "utf8");
    expect(routes).toContain("LEGACY_MODEL_PAGES");
    expect(routes).not.toContain('"/react/text-to-speech/kokoro"');
  });
});
