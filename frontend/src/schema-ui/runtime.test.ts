import { describe, expect, it } from "vitest";
import { compile, type Page, type PageNode } from "./contract";
import { HOST_CAPABILITIES, type ExtEndpoint, type LogicHost, type PageOptions } from "./host";
import { eventValue, getPath, makeActions, normalizeActions, setPathIn, type ActionDeps } from "./runtime";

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

describe("normalizeActions", () => {
  it("turns every form into a list of { call }", () => {
    expect(normalizeActions("ext:a")).toEqual([{ call: "ext:a" }]);
    expect(normalizeActions({ call: "host:history.add" })).toEqual([{ call: "host:history.add" }]);
    expect(normalizeActions(["ext:a", { call: "ext:b" }])).toEqual([{ call: "ext:a" }, { call: "ext:b" }]);
    expect(normalizeActions(undefined)).toEqual([]);
    expect(normalizeActions({ nope: 1 })).toEqual([]);
  });
});

// ---------------------------------------------------------------- a page wired to plain variables

const btn = (onClick: unknown): PageNode => ({ type: "Button", props: { onClick: onClick as any }, children: ["go"] });

/** A checked page whose calls are the ones its buttons make. */
function pageOf(buttons: unknown[], data: PageNode[] = []): Page {
  const r = compile(
    {
      type: "EnginePage",
      props: { id: "t", title: "T", history: "h", output: "out", state: { text: "hi", seed: 5, use_random_seed: true, voice: "a", out: null } },
      children: [...data, ...buttons.map(btn)],
    },
    { trust: "trusted", hostCapabilities: HOST_CAPABILITIES }
  );
  expect(r.ok, JSON.stringify(r.diagnostics)).toBe(true);
  return r.page!;
}

type Answer = { ok?: boolean; status?: number; body?: unknown };

function harness(page: Page, endpoints: Record<string, ExtEndpoint>, answer: (url: string, init: RequestInit) => Answer = () => ({ body: {} }), logic?: LogicHost) {
  const box = {
    state: { ...(page.state as Record<string, any>) },
    history: [] as any[],
    data: {} as Record<string, unknown>,
    error: "",
    calls: [] as Array<{ url: string; init: RequestInit }>,
  };
  const options: PageOptions = { trust: "trusted", resolveExt: (fn) => (Object.prototype.hasOwnProperty.call(endpoints, fn) ? endpoints[fn] : undefined) };
  const deps: ActionDeps = {
    page,
    options,
    getState: () => box.state,
    getData: () => box.data,
    getLogic: () => logic,
    setState: (u) => (box.state = u(box.state)),
    replaceState: (s) => (box.state = s),
    setHistory: (u) => (box.history = u(box.history)),
    setData: (u) => (box.data = u(box.data)),
    setError: (m) => (box.error = m),
    fetch: (async (url: string, init: RequestInit) => {
      box.calls.push({ url, init });
      const a = answer(url, init);
      return { ok: a.ok ?? true, status: a.status ?? 200, statusText: "", text: async () => (a.body === undefined ? "" : JSON.stringify(a.body)) } as Response;
    }) as unknown as typeof fetch,
  };
  return { box, ...makeActions(deps) };
}

describe("running count (what the page's download notice follows)", () => {
  const page = pageOf(["ext:generate"]);
  const eps = { generate: { url: "/api/gen" } };

  it("counts an action from its start to its end, also when it fails", async () => {
    for (const ok of [true, false]) {
      let running = 0;
      const seen: number[] = [];
      const deps: ActionDeps = {
        page,
        options: { resolveExt: (fn) => (fn === "generate" ? eps.generate : undefined) },
        getState: () => ({}),
        getData: () => ({}),
        setState: () => {},
        replaceState: () => {},
        setHistory: () => {},
        setData: () => {},
        setError: () => {},
        setRunning: (c) => (running += c),
        fetch: (async () => {
          seen.push(running);
          return { ok, status: ok ? 200 : 500, statusText: "", text: async () => "{}" } as Response;
        }) as unknown as typeof fetch,
      };
      await makeActions(deps).runAction("ext:generate");
      expect(seen).toEqual([1]);
      expect(running).toBe(0);
    }
  });
});

const body = (c: { init: RequestInit }) => JSON.parse(c.init.body as string);

describe("ext calls", () => {
  const page = pageOf(["ext:generate", "ext:unload", "ext:speakers"]);
  const eps = { generate: { url: "/api/gen", omit: ["use_random_seed"] }, unload: { url: "/api/unload" }, speakers: { url: "/api/speakers", method: "GET" as const } };

  it("POST the whole state minus omit, and return the answer", async () => {
    const h = harness(page, eps, () => ({ body: { audio: "x" } }));
    expect(await h.callExt("generate")).toEqual({ audio: "x" });
    expect(h.box.calls[0].url).toBe("/api/gen");
    expect(h.box.calls[0].init.method).toBe("POST");
    expect(body(h.box.calls[0])).toEqual({ text: "hi", seed: 5, voice: "a", out: null });
  });
  it("sends the body it is given instead of the state (args, or the batch runner's params)", async () => {
    const h = harness(page, eps);
    await h.callExt("generate", { text: "line 2", seed: 6 });
    expect(body(h.box.calls[0])).toEqual({ text: "line 2", seed: 6 });
  });
  it("sends no body on a GET", async () => {
    const h = harness(page, eps, () => ({ body: ["a", "b"] }));
    expect(await h.callExt("speakers")).toEqual(["a", "b"]);
    expect(h.box.calls[0].init.method).toBe("GET");
    expect(h.box.calls[0].init.body).toBeUndefined();
  });
  it("applies an envelope: a state patch of declared fields only, and the output field", async () => {
    const h = harness(page, eps, () => ({ body: { state: { voice: "z", sneaky: 1 }, output: { url: "/o.wav" } } }));
    await h.callExt("generate");
    expect(h.box.state.voice).toBe("z");
    expect("sneaky" in h.box.state).toBe(false);
    expect(h.box.state.out).toEqual({ url: "/o.wav" });
  });
  it("leaves an answer that is not an envelope alone", async () => {
    const h = harness(page, eps, () => ({ body: { audio: "x", metadata: {} } }));
    const before = JSON.stringify(h.box.state);
    await h.callExt("generate");
    expect(JSON.stringify(h.box.state)).toBe(before);
  });
  it("treats the app's own engines as returning the history item, and sends no nulls to them", async () => {
    const h = harness(page, { generate: { url: "/api/gradio/x", legacy: true, omit: ["use_random_seed"] } }, () => ({ body: { audio: { url: "/a.wav" }, metadata: { seed: 1 } } }));
    expect(await h.callExt("generate")).toEqual({ history: { audio: { url: "/a.wav" }, metadata: { seed: 1 } } });
    expect(body(h.box.calls[0])).toEqual({ text: "hi", seed: 5, voice: "a" });
  });
  it("fails on an error status", async () => {
    const h = harness(page, eps, () => ({ ok: false, status: 500 }));
    await expect(h.callExt("generate")).rejects.toThrow("ext:generate: 500");
  });
  it("refuses a function the page does not list, and one the host has no endpoint for", async () => {
    const h = harness(page, eps);
    await expect(h.callExt("nope")).rejects.toThrow("does not list ext:nope");
    await expect(h.callExt("constructor")).rejects.toThrow("does not list ext:constructor");
    const h2 = harness(page, {});
    await expect(h2.callExt("generate")).rejects.toThrow("no endpoint for ext:generate");
    expect(h.box.calls).toHaveLength(0);
    expect(h2.box.calls).toHaveLength(0);
  });
});

describe("actions", () => {
  it("an answer that is a list (Tortoise: one entry per chunk) adds each entry, in order, ahead of the old ones", async () => {
    const h = harness(pageOf(["ext:generate"]), { generate: { url: "/g" } }, () => ({ body: [{ audio: "c1" }, { audio: "c2" }] }));
    h.box.history = [{ audio: "old" }];
    await h.generate();
    expect(h.box.history).toEqual([{ audio: "c1" }, { audio: "c2" }, { audio: "old" }]);
  });

  it("then: history.add puts what the call before it returned first in the history", async () => {
    const page = pageOf([{ call: "ext:generate", then: [{ call: "host:history.add" }] }]);
    const h = harness(page, { generate: { url: "/g", legacy: true } }, () => ({ body: { audio: "a1" } }));
    await h.runAction({ call: "ext:generate", then: [{ call: "host:history.add" }] });
    expect(h.box.history).toEqual([{ audio: "a1" }]);
    await h.runAction({ call: "ext:generate", then: [{ call: "host:history.add" }] });
    expect(h.box.history).toHaveLength(2);
  });
  it("history.add takes the `history` field of an envelope, or args.item", async () => {
    const page = pageOf([{ call: "ext:generate", then: [{ call: "host:history.add" }] }, { call: "host:history.add", args: { item: "seed" } }]);
    const h = harness(page, { generate: { url: "/g" } }, () => ({ body: { history: { n: 1 }, output: null } }));
    await h.runAction({ call: "ext:generate", then: [{ call: "host:history.add" }] });
    expect(h.box.history).toEqual([{ n: 1 }]);
    await h.runAction({ call: "host:history.add", args: { item: "seed" } });
    expect(h.box.history[0]).toBe(5);
  });
  it("history.clear empties it", async () => {
    const page = pageOf([{ call: "host:history.clear" }]);
    const h = harness(page, {});
    h.box.history = [1, 2];
    await h.runAction("host:history.clear");
    expect(h.box.history).toEqual([]);
  });
  it("state.patch sets declared fields from expressions that see the state, and no others", async () => {
    const page = pageOf([{ call: "host:state.patch", args: { seed: "seed + 1", voice: "'z'" } }]);
    const h = harness(page, {});
    await h.runAction({ call: "host:state.patch", args: { seed: "seed + 1", voice: "'z'", sneaky: "1" } });
    expect(h.box.state).toMatchObject({ seed: 6, voice: "z" });
    expect("sneaky" in h.box.state).toBe(false);
  });
  it("args can use the loop variables of where the button is", async () => {
    const page = pageOf([{ call: "host:state.patch", args: { voice: "'z'" } }]);
    const h = harness(page, {});
    await h.runAction({ call: "host:state.patch", args: { voice: "v" } }, { v: "from-loop" });
    expect(h.box.state.voice).toBe("from-loop");
  });
  it("state.reset puts the declared values back", async () => {
    const page = pageOf(["host:state.reset"]);
    const h = harness(page, {});
    h.box.state = { text: "changed", seed: 99 };
    await h.runAction("host:state.reset");
    expect(h.box.state).toEqual({ text: "hi", seed: 5, use_random_seed: true, voice: "a", out: null });
  });
  it("ext:<fn> with args sends only those, as values of the expressions", async () => {
    const page = pageOf([{ call: "ext:generate", args: { prompt: "text", n: "seed * 2" } }]);
    const h = harness(page, { generate: { url: "/g" } });
    await h.runAction({ call: "ext:generate", args: { prompt: "text", n: "seed * 2" } });
    expect(body(h.box.calls[0])).toEqual({ prompt: "hi", n: 10 });
  });
  it("a failing step stops its chain and is reported, not thrown", async () => {
    const page = pageOf([{ call: "ext:generate", then: [{ call: "host:history.add" }] }, "ext:unload"]);
    const h = harness(page, { generate: { url: "/g" }, unload: { url: "/u" } }, (url) => (url === "/g" ? { ok: false, status: 503 } : { body: {} }));
    await expect(h.runAction({ call: "ext:generate", then: [{ call: "host:history.add" }] })).resolves.toBeUndefined();
    expect(h.box.error).toContain("503");
    expect(h.box.history).toEqual([]);
    await h.runAction("ext:unload");
    expect(h.box.error).toBe("");
  });
  it("refuses a capability the host lacks or the page did not list, and what the page never listed", async () => {
    const page = pageOf([{ call: "host:history.clear" }]);
    const h = harness(page, {});
    for (const a of ["host:deleteEverything", "host:history.add", "logic:run", "ext:generate"]) {
      await h.runAction(a);
      expect(h.box.error, a).not.toBe("");
    }
    expect(h.box.calls).toHaveLength(0);
  });
  it("ignores a missing action", async () => {
    const h = harness(pageOf(["host:state.reset"]), {});
    await h.runAction(undefined);
    expect(h.box.error).toBe("");
  });
});

describe("generate and data", () => {
  it("generate calls ext:generate and puts the item first in the history", async () => {
    const page = pageOf(["ext:generate"]);
    const h = harness(page, { generate: { url: "/g", legacy: true } }, () => ({ body: { audio: "a", metadata: { seed: 1 } } }));
    const item = await h.generate({ text: "line", seed: 2 });
    expect(item).toEqual({ audio: "a", metadata: { seed: 1 } });
    expect(h.box.history).toEqual([item]);
    expect(body(h.box.calls[0])).toEqual({ text: "line", seed: 2 });
  });
  it("generate needs the page to list ext:generate, which the compiler does for <HyperParameters>", async () => {
    const r = compile({ type: "EnginePage", props: { id: "t", title: "T", state: { text: "hi", seed: 1 } }, children: [{ type: "HyperParameters" }] }, { trust: "trusted" });
    expect(r.page!.calls.ext).toEqual(["generate"]);
    const withHp = harness(r.page!, { generate: { url: "/g" } }, () => ({ body: { n: 1 } }));
    expect(await withHp.generate()).toEqual({ n: 1 });
    const without = harness(pageOf(["ext:unload"]), { generate: { url: "/g" }, unload: { url: "/u" } });
    await expect(without.generate()).rejects.toThrow("does not list ext:generate");
  });
  const data: PageNode[] = [{ type: "Data", props: { id: "voices", source: "ext:voices", deps: ["voice"] } }];
  it("loadData stores an ext source's answer, sending the fields it depends on", async () => {
    const page = pageOf(["ext:generate"], data);
    const h = harness(page, { voices: { url: "/v", method: "POST" }, generate: { url: "/g" } }, () => ({ body: ["x", "y"] }));
    await h.loadData("voices");
    expect(h.box.data).toEqual({ voices: ["x", "y"] });
    expect(body(h.box.calls[0])).toEqual({ voice: "a" });
  });
  it("loadData reports a failure and a host source it has no provider for", async () => {
    const page = pageOf(["ext:generate"], data);
    const h = harness(page, { voices: { url: "/v" }, generate: { url: "/g" } }, () => ({ ok: false, status: 500 }));
    await h.loadData("voices");
    expect(h.box.error).toContain("500");
    expect(h.box.data).toEqual({});
    const hostData: PageNode[] = [{ type: "Data", props: { id: "m", source: "host:audiocpp.models" } }];
    const r = compile({ type: "EnginePage", props: { id: "t", title: "T", state: {} }, children: [...hostData, btn("ext:generate")] }, { trust: "trusted" });
    const h2 = harness(r.page!, {});
    await h2.loadData("m");
    expect(h2.box.error).toContain("no provider");
  });
});

describe("logic calls (the sandbox lane)", () => {
  const page = pageOf([{ call: "logic:run", args: { n: "seed" }, then: [{ call: "host:history.add" }] }, "logic:other"]);
  const fake = (answer: unknown = { ok: true }, values: Record<string, unknown> = { count: 3 }) => {
    const calls: Array<{ fn: string; body: Record<string, unknown> }> = [];
    const host: LogicHost = {
      values: () => values,
      subscribe: () => () => {},
      call: async (fn, body) => (calls.push({ fn, body }), answer),
      dispose: () => {},
    };
    return { host, calls };
  };

  it("sends the evaluated args, or the whole state without args", async () => {
    const { host, calls } = fake();
    const h = harness(page, {}, undefined, host);
    await h.runAction({ call: "logic:run", args: { n: "seed", doubled: "seed * 2" } });
    expect(calls[0]).toEqual({ fn: "run", body: { n: 5, doubled: 10 } });
    await h.runAction("logic:other");
    expect(calls[1].body).toEqual({ text: "hi", seed: 5, use_random_seed: true, voice: "a", out: null });
  });
  it("lets expressions read $logic values", async () => {
    const { host, calls } = fake({}, { count: 3 });
    const h = harness(page, {}, undefined, host);
    await h.runAction({ call: "logic:run", args: { n: "$logic.count + 1", missing: "$logic.nope" } });
    expect(calls[0].body).toEqual({ n: 4, missing: null });
  });
  it("applies an envelope answer like an ext call, and passes the answer down a then chain", async () => {
    const { host } = fake({ state: { voice: "z", sneaky: 1 }, output: { url: "/o.wav" }, history: { n: 7 } });
    const h = harness(page, {}, undefined, host);
    await h.runAction({ call: "logic:run", then: [{ call: "host:history.add" }] });
    expect(h.box.state.voice).toBe("z");
    expect("sneaky" in h.box.state).toBe(false);
    expect(h.box.state.out).toEqual({ url: "/o.wav" });
    expect(h.box.history).toEqual([{ n: 7 }]);
    expect(h.box.error).toBe("");
  });
  it("fails clearly when the host started no sandbox, or the page did not list the function", async () => {
    const h = harness(page, {});
    await h.runAction("logic:run");
    expect(h.box.error).toContain("did not start");
    const { host, calls } = fake();
    const h2 = harness(page, {}, undefined, host);
    await h2.runAction("logic:unlisted");
    expect(h2.box.error).toContain("does not list logic:unlisted");
    expect(calls).toHaveLength(0);
  });
  it("reports a sandbox failure and stops the chain", async () => {
    const host: LogicHost = { values: () => ({}), subscribe: () => () => {}, call: async () => Promise.reject(new Error("sandbox crashed")), dispose: () => {} };
    const h = harness(page, {}, undefined, host);
    await h.runAction({ call: "logic:run", then: [{ call: "host:history.add" }] });
    expect(h.box.error).toBe("sandbox crashed");
    expect(h.box.history).toEqual([]);
  });
});
