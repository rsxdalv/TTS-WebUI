import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Entry, Result } from "../../../components/onnx/search/types";
import { buildItems, discoveryOrder, filterItems, isHad } from "./items";
import { SEARCH_TTL_MS, audioCppSearchItems, clearSearchCache, searchModels, searcherItems } from "./searcher";

const entry = (over: Partial<Entry> & { name: string }): Entry =>
  ({ origin: "sherpa-onnx", task: "tagging", runnable: true, pinned: false, ...over }) as Entry;
const result = (items: Entry[]): Result => ({ sources: [], total: items.length, offset: 0, limit: 24, items });

describe("the ONNX searcher in the catalog", () => {
  beforeEach(clearSearchCache);

  it("asks once for the same text, and again after the ttl", async () => {
    let t = 0;
    const get = vi.fn(async (_url: string) => result([entry({ name: "ced" })]));
    const ask = (text: string) => searchModels(text, { server: "/s", now: () => t, get });
    await Promise.all([ask("CED"), ask(" ced ")]);
    await ask("ced");
    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0][0]).toContain("/s/models?q=ced&stack=true");
    t = SEARCH_TTL_MS + 1;
    await ask("ced");
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("asks nothing for a text that is too short, and keeps a failure for a short while", async () => {
    let t = 0;
    const get = vi.fn(async () => {
      throw new Error("down");
    });
    expect(await searchModels("c", { server: "/s", get })).toEqual({ items: [], error: "" });
    expect(get).not.toHaveBeenCalled();
    const r = await searchModels("ced", { server: "/s", now: () => t, get });
    expect(r.error).toBe("down");
    await searchModels("ced", { server: "/s", now: () => t, get });
    expect(get).toHaveBeenCalledTimes(1);
    t = 21_000;
    await searchModels("ced", { server: "/s", now: () => t, get });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("lists what it found as ONNX cards, leaves out what the list has, and finds them by name", () => {
    const have = buildItems([], null, null, null);
    const cards = searcherItems([entry({ name: "ced-mini", title: "CED audio tagging", size_mb: 45 })], have);
    expect(cards.map((c) => [c.key, c.name, c.runtime, c.category, isHad(c)])).toEqual([["onnx-search:sherpa-onnx/ced-mini", "CED audio tagging", "ONNX", "tools", false]]);
    expect(filterItems(discoveryOrder(cards), { query: "ced", category: "", runtime: "ONNX", onlyNew: false, installed: false })).toHaveLength(1);
    expect(filterItems(cards, { query: "", category: "", runtime: "", onlyNew: false, installed: true })).toHaveLength(0);
    const installed = [{ ...cards[0], builds: [{ package_name: "pkg.ced" } as never] }];
    expect(searcherItems([entry({ name: "ced-mini", package: "pkg.ced" })], installed)).toEqual([]);
  });

  it("lists an audio.cpp family the app cannot install, and leaves out one it offers", () => {
    const fam = (family: string, offer: boolean, tasks = ["s2s"]) => ({
      family,
      name: family.toUpperCase(),
      status: "supported",
      tasks,
      packages: [{ id: `${family}_x`, offer, size_mb: 63, why_not: offer ? undefined : "the app does not install this model" }],
    });
    const cards = audioCppSearchItems([fam("apollo", false), fam("ace_step", true, ["music"])]);
    expect(cards.map((c) => [c.key, c.runtime, c.category, isHad(c)])).toEqual([["audiocpp-search:apollo", "audio.cpp", "audio-conversion", false]]);
    expect(filterItems(cards, { query: "apollo", category: "", runtime: "audio.cpp", onlyNew: false, installed: false })).toHaveLength(1);
  });
});
