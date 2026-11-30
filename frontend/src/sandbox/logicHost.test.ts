// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { MessageChannel as NodeChannel } from "node:worker_threads";
import { extCallCapability } from "./capabilities";
import type { Spawner } from "./host";
import { createLogicHost } from "./logicHost";
import { PROTOCOL_VERSION } from "./protocol";

/**
 * A spawner whose guest is a function of the test (standing in for the iframe: the isolation is the harness's job,
 * see harness/main.ts). `boots` counts how many sandboxes were started.
 */
const fakeGuest = (script: (port: any, post: (m: unknown) => void, boot: number) => void) => {
  let boots = 0;
  const spawn: Spawner = () => {
    const ch = new NodeChannel();
    const post = (m: unknown) => ch.port2.postMessage(m);
    script(ch.port2, post, ++boots);
    return {
      port: ch.port1 as any,
      dispose() {
        ch.port1.close();
        ch.port2.close();
      },
    };
  };
  return { spawn, boots: () => boots };
};
const ready = (post: (m: unknown) => void, fns: string[], state = {}) => post({ t: "ready", v: PROTOCOL_VERSION, fns, state });
const echo = (port: any, post: (m: unknown) => void) => port.on("message", (m: any) => m.t === "call" && post({ t: "result", id: m.id, ok: true, value: { fn: m.fn, args: m.args } }));
const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const quiet = { warn: () => {} };

describe("createLogicHost", () => {
  it("has no values until the logic is up, then its state, and tells the listeners", async () => {
    const g = fakeGuest((port, post) => {
      echo(port, post);
      setTimeout(() => ready(post, ["f"], { n: 1 }), 5);
    });
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn: g.spawn, ...quiet });
    const empty = host.values();
    expect(empty).toEqual({});
    expect(host.values()).toBe(empty); // the same object until something changes
    const heard = vi.fn();
    const off = host.subscribe(heard);
    await wait();
    expect(host.values()).toEqual({ n: 1 });
    expect(heard).toHaveBeenCalled();
    off();
    host.dispose();
  });

  it("runs a call with the body, and tells the logic the body as the host state", async () => {
    const seen: unknown[] = [];
    const g = fakeGuest((port, post) => {
      port.on("message", (m: any) => {
        if (m.t === "host-state") seen.push(m.state);
        if (m.t === "call") post({ t: "result", id: m.id, ok: true, value: { state: { note: "hi" } } });
      });
      ready(post, ["f"]);
    });
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn: g.spawn, ...quiet });
    await expect(host.call("f", { a: 1 })).resolves.toEqual({ state: { note: "hi" } });
    await wait(10);
    expect(seen).toEqual([{ a: 1 }]);
    host.dispose();
  });

  it("gives a new values object when the logic changes its state", async () => {
    const g = fakeGuest((_p, post) => {
      ready(post, ["f"], { a: 1 });
      setTimeout(() => post({ t: "state", patch: { a: 2 } }), 20);
    });
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn: g.spawn, ...quiet });
    await wait(10);
    const first = host.values();
    expect(first).toEqual({ a: 1 });
    await wait(40);
    expect(host.values()).toEqual({ a: 2 });
    expect(host.values()).not.toBe(first);
    host.dispose();
  });

  it("starts a new sandbox for the call after one died, with a fresh state", async () => {
    const warn = vi.fn();
    const g = fakeGuest((port, post, boot) => {
      if (boot === 1) {
        ready(post, ["f"], { gen: 1 });
        setTimeout(() => post({ t: "result", id: -1 }), 20); // breaks the contract: the first sandbox is killed
      } else {
        echo(port, post);
        ready(post, ["f"], { gen: boot });
      }
    });
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn: g.spawn, warn });
    await wait(60);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("stopped"));
    await expect(host.call("f", {})).resolves.toMatchObject({ fn: "f" });
    expect(g.boots()).toBe(2);
    expect(host.values()).toEqual({ gen: 2 });
    host.dispose();
  });

  it("gives up after maxRestarts and says why", async () => {
    const g = fakeGuest((_p, post) => {
      ready(post, ["f"]);
      setTimeout(() => post({ t: "result", id: -1 }), 5);
    });
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn: g.spawn, maxRestarts: 2, ...quiet });
    for (let i = 0; i < 3; i++) await wait(30), await host.call("f", {}).catch(() => {});
    await wait(30);
    await expect(host.call("f", {})).rejects.toThrow(/keeps stopping/);
    expect(g.boots()).toBe(3); // the first, and two restarts
    host.dispose();
  });

  it("fails calls with the reason when the code does not load, and warns", async () => {
    const warn = vi.fn();
    const spawn: Spawner = (_i, onFatal) => {
      queueMicrotask(() => onFatal("SyntaxError: bad"));
      return fakeGuest(() => {}).spawn(_i, onFatal);
    };
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn, maxRestarts: 0, warn });
    await expect(host.call("f", {})).rejects.toThrow(/SyntaxError/);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("could not start"));
    host.dispose();
  });

  it("warns about a function the page lists and the code lacks", async () => {
    const warn = vi.fn();
    const g = fakeGuest((_p, post) => ready(post, ["a"]));
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn: g.spawn, expectFns: ["a", "b"], warn });
    await wait();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("logic:b"));
    expect(warn).toHaveBeenCalledTimes(1);
    host.dispose();
  });

  it("disposes: no more calls, the sandbox is gone, the listeners are dropped", async () => {
    const g = fakeGuest((_p, post) => ready(post, ["f"]));
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn: g.spawn, ...quiet });
    await wait();
    host.dispose();
    await expect(host.call("f", {})).rejects.toThrow(/closed/);
    host.dispose(); // twice is fine
  });

  it("a page closed while the sandbox is still starting leaves nothing running", async () => {
    let disposed = 0;
    const spawn: Spawner = () => {
      const ch = new NodeChannel();
      setTimeout(() => ch.port2.postMessage({ t: "ready", v: PROTOCOL_VERSION, fns: [], state: {} }), 20);
      return { port: ch.port1 as any, dispose: () => (disposed++, ch.port1.close(), ch.port2.close()) };
    };
    const host = createLogicHost({ name: "t", source: { code: "x" }, spawn, ...quiet });
    host.dispose();
    await wait(60);
    expect(disposed).toBeGreaterThan(0);
  });
});

describe("extCallCapability", () => {
  const resolveExt = (fn: string) => (fn === "voices" ? { url: "/api/voices", method: "POST" as const, omit: ["secret"] } : fn === "info" ? { url: "/api/info", method: "GET" as const } : undefined);

  it("calls only what the page lists, at the host's own endpoint", async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => new Response(JSON.stringify({ voices: ["a"] }), { status: 200 }));
    const cap = extCallCapability({ listed: ["voices", "info"], resolveExt, fetch: f as any });
    await expect(cap({ fn: "voices", body: { model: "v2", secret: "x" } }, { name: "ext.call", sandbox: "t" })).resolves.toEqual({ voices: ["a"] });
    expect(f).toHaveBeenCalledWith("/api/voices", expect.objectContaining({ method: "POST", body: '{"model":"v2"}' }));
    await cap({ fn: "info" }, { name: "ext.call", sandbox: "t" });
    expect(f).toHaveBeenLastCalledWith("/api/info", expect.objectContaining({ method: "GET", body: undefined }));
    await expect(cap({ fn: "delete_everything" }, { name: "ext.call", sandbox: "t" })).rejects.toThrow(/does not list/);
    await expect(cap({ fn: "http://evil.test/" }, { name: "ext.call", sandbox: "t" })).rejects.toThrow(/does not list/);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("refuses a listed name the host has no endpoint for, and a failing answer", async () => {
    const cap = extCallCapability({ listed: ["nowhere", "voices"], resolveExt, fetch: (async () => new Response("no", { status: 500, statusText: "Boom" })) as any });
    await expect(cap({ fn: "nowhere" }, { name: "ext.call", sandbox: "t" })).rejects.toThrow(/no endpoint/);
    await expect(cap({ fn: "voices" }, { name: "ext.call", sandbox: "t" })).rejects.toThrow(/500/);
    // an error body from the host is passed on in its own words
    const said = extCallCapability({ listed: ["voices"], resolveExt, fetch: (async () => new Response(JSON.stringify({ error: "cancelled" }), { status: 500 })) as any });
    await expect(said({ fn: "voices" }, { name: "ext.call", sandbox: "t" })).rejects.toThrow("ext:voices: cancelled");
  });
});
