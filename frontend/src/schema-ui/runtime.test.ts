import { describe, expect, it } from "vitest";
import { eventValue, getPath, makeActions, setPathIn, type ActionDeps } from "./runtime";
import type { EnginePageProps } from "./types";

describe("state paths", () => {
  it("sets a path without touching the original", () => {
    const a = { x: 1, o: { p: 1, q: 2 } };
    const b = setPathIn(a, "o.p", 9);
    expect(b).toEqual({ x: 1, o: { p: 9, q: 2 } });
    expect(a.o.p).toBe(1);
    expect(b.o).not.toBe(a.o);
  });
  it("makes the objects on the way", () => {
    expect(setPathIn({}, "a.b.c", 1)).toEqual({ a: { b: { c: 1 } } });
    expect(setPathIn({ a: 5 }, "a.b", 1)).toEqual({ a: { b: 1 } });
  });
  it("refuses a path that could reach a prototype", () => {
    for (const p of ["__proto__.x", "a.__proto__.x", "constructor.prototype.x", "a..b", ""]) {
      expect(setPathIn({}, p, 1), p).toEqual({});
    }
    expect(({} as any).x).toBeUndefined();
  });
  it("reads only own properties", () => {
    expect(getPath({ a: { b: 2 } }, "a.b")).toBe(2);
    expect(getPath({ a: 1 }, "a.b")).toBeUndefined();
    expect(getPath({}, "constructor")).toBeUndefined();
    expect(getPath({ a: [1, 2] }, "a.1")).toBe(2);
    expect(getPath({ a: [1, 2] }, "a.map")).toBeUndefined();
  });
  it("sets inside a list by index and keeps it a list", () => {
    const b = setPathIn({ items: [{ v: 1 }, { v: 2 }] }, "items.1.v", 9);
    expect(b).toEqual({ items: [{ v: 1 }, { v: 9 }] });
    expect(Array.isArray(b.items)).toBe(true);
  });
  it("reads change events like the host's parseFormChange", () => {
    expect(eventValue({ target: { value: "3", type: "number" } })).toBe(3);
    expect(eventValue({ target: { value: "3", type: "range" } })).toBe(3);
    expect(eventValue({ target: { checked: true, type: "checkbox" } })).toBe(true);
    expect(eventValue({ target: { value: "abc", type: "text" } })).toBe("abc");
    expect(eventValue({ target: { value: "abc" } })).toBe("abc");
  });
});

// A page wired to plain variables.
function harness(page: EnginePageProps, answer: (url: string, init: RequestInit) => { ok?: boolean; status?: number; body?: unknown } = () => ({ body: {} })) {
  const defaults = (page.defaults ?? {}) as Record<string, any>;
  const box = { state: { ...defaults } as Record<string, any>, history: [] as any[], data: {} as Record<string, unknown>, runs: {} as Record<string, any>, calls: [] as Array<{ url: string; init: RequestInit }> };
  const deps: ActionDeps = {
    getPage: () => page,
    getState: () => box.state,
    setState: (u) => (box.state = u(box.state)),
    replaceState: (s) => (box.state = s),
    defaults,
    setHistory: (u) => (box.history = u(box.history)),
    setData: (u) => (box.data = u(box.data)),
    setRuns: (u) => (box.runs = u(box.runs)),
    fetch: (async (url: string, init: RequestInit) => {
      box.calls.push({ url, init });
      const a = answer(url, init);
      return { ok: a.ok ?? true, status: a.status ?? 200, statusText: "", text: async () => (a.body === undefined ? "" : JSON.stringify(a.body)) } as Response;
    }) as unknown as typeof fetch,
  };
  return { box, ...makeActions(deps) };
}

const page: EnginePageProps = {
  id: "t",
  defaults: { text: "hi", seed: 5, use_random_seed: true, voice: "a" },
  resetBlank: ["text"],
  ext: {
    generate: { url: "/api/gen", method: "POST", body: "state", omit: ["use_random_seed"], result: "history" },
    voices: { url: "/api/voices?model={model}", result: "data:voices" },
    unload: { url: "/api/unload", method: "POST", body: null },
    named: { url: "/api/named", body: { who: "{voice}", n: "{seed}", fixed: "x" } },
  },
};

describe("ext calls", () => {
  it("POST the state minus omit, and put the answer first in the history", async () => {
    const h = harness(page, () => ({ body: { audio: { url: "u" } } }));
    h.box.state.model = "m1";
    const out = await h.callExt("generate", {});
    expect(out).toEqual({ audio: { url: "u" } });
    expect(h.box.history).toEqual([{ audio: { url: "u" } }]);
    expect(h.box.calls[0].url).toBe("/api/gen");
    expect(h.box.calls[0].init.method).toBe("POST");
    const sent = JSON.parse(h.box.calls[0].init.body as string);
    expect(sent).toEqual({ text: "hi", seed: 5, voice: "a", model: "m1" });
    expect("use_random_seed" in sent).toBe(false);
    await h.callExt("generate", {});
    expect(h.box.history).toHaveLength(2);
  });
  it("uses the state it is given (the batch runner's params) instead of the page's", async () => {
    const h = harness(page);
    await h.callExt("generate", {}, { state: { text: "line 2", seed: 6 } });
    expect(JSON.parse(h.box.calls[0].init.body as string)).toEqual({ text: "line 2", seed: 6 });
  });
  it("GETs without a body, fills the url from the state, and stores data:<id>", async () => {
    const h = harness(page, () => ({ body: ["a", "b"] }));
    h.box.state.model = "v2";
    await h.callExt("voices", {});
    expect(h.box.calls[0].url).toBe("/api/voices?model=v2");
    expect(h.box.calls[0].init.method).toBe("GET");
    expect(h.box.calls[0].init.body).toBeUndefined();
    expect(h.box.data).toEqual({ voices: ["a", "b"] });
    expect(h.box.history).toEqual([]);
  });
  it("lets the caller choose where the answer goes", async () => {
    const h = harness(page, () => ({ body: [1] }));
    await h.callExt("voices", {}, { into: "data:other" });
    expect(h.box.data).toEqual({ other: [1] });
  });
  it("POSTs with no body when the page says body null, and keeps an empty answer null", async () => {
    const h = harness(page, () => ({}));
    expect(await h.callExt("unload", {})).toBeNull();
    expect(h.box.calls[0].init.method).toBe("POST");
    expect(h.box.calls[0].init.body).toBeUndefined();
  });
  it("fills a body template from the state, keeping types", async () => {
    const h = harness(page);
    await h.callExt("named", {});
    expect(JSON.parse(h.box.calls[0].init.body as string)).toEqual({ who: "a", n: 5, fixed: "x" });
    expect(h.box.calls[0].init.method).toBe("POST");
  });
  it("reports pending and error in $run", async () => {
    const h = harness(page, () => ({ ok: false, status: 500 }));
    const p = h.callExt("generate", {});
    expect(h.box.runs.generate).toEqual({ pending: true });
    await expect(p).rejects.toThrow("generate: 500");
    expect(h.box.runs.generate.pending).toBe(false);
    expect(h.box.runs.generate.error).toContain("500");
  });
  it("refuses a name the page did not declare, and never reaches prototype members", async () => {
    const h = harness(page);
    await expect(h.callExt("nope", {})).rejects.toThrow("declares no ext.nope");
    await expect(h.callExt("constructor", {})).rejects.toThrow("declares no ext.constructor");
    expect(h.box.calls).toHaveLength(0);
  });
});

describe("actions", () => {
  it("run ext:<name>, and survive its failure", async () => {
    const h = harness(page, () => ({ ok: false, status: 503 }));
    await expect(h.runAction("ext:generate", {})).resolves.toBeUndefined();
    expect(h.box.runs.generate.error).toBeDefined();
  });
  it("state:set takes a template and keeps the type of a lone hole", async () => {
    const h = harness(page);
    await h.runAction({ do: "state:set", path: "seed", value: "{seed + 1}" }, {});
    expect(h.box.state.seed).toBe(6);
    await h.runAction({ do: "state:set", path: "label", value: "v {seed}" }, {});
    expect(h.box.state.label).toBe("v 6");
    await h.runAction({ do: "state:set", path: "flag", value: true }, {});
    expect(h.box.state.flag).toBe(true);
  });
  it("state:set can use a loop variable", async () => {
    const h = harness(page);
    await h.runAction({ do: "state:set", path: "voice", value: "{v}" }, { vars: { v: "zed" } });
    expect(h.box.state.voice).toBe("zed");
  });
  it("state:merge merges an object of templates", async () => {
    const h = harness(page);
    await h.runAction({ do: "state:merge", value: { seed: "{seed * 2}", extra: 1 } }, {});
    expect(h.box.state).toMatchObject({ seed: 10, extra: 1, text: "hi" });
  });
  it("state:reset restores the defaults and empties resetBlank keys", async () => {
    const h = harness(page);
    h.box.state = { text: "changed", seed: 99, junk: 1 };
    await h.runAction("state:reset", {});
    expect(h.box.state).toEqual({ text: "", seed: 5, use_random_seed: true, voice: "a" });
  });
  it("chains `then` in order, and stops the chain when a step fails", async () => {
    const h = harness(page, (url) => (url === "/api/unload" ? { ok: false, status: 500 } : { body: {} }));
    await h.runAction({ do: "state:set", path: "step", value: 1, then: [{ do: "state:set", path: "step", value: 2 }, "ext:generate"] }, {});
    expect(h.box.state.step).toBe(2);
    expect(h.box.history).toHaveLength(1);
    await h.runAction({ do: "ext:unload", then: { do: "state:set", path: "after", value: 1 } }, {});
    expect("after" in h.box.state).toBe(false);
  });
  it("ignores an unknown action, a missing one and a prototype path", async () => {
    const h = harness(page);
    const before = JSON.stringify(h.box.state);
    await h.runAction("host:deleteEverything", {});
    await h.runAction(undefined, {});
    await h.runAction({ do: "state:set", path: "__proto__.polluted", value: 1 }, {});
    expect(JSON.stringify(h.box.state)).toBe(before);
    expect(({} as any).polluted).toBeUndefined();
    expect(h.box.calls).toHaveLength(0);
  });
});
