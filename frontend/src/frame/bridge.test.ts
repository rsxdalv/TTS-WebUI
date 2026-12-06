import { describe, expect, it, vi } from "vitest";
import { createBridge, enginePath, isEnginePackage, navPath, type HostActions } from "./bridge";
import { LIMITS, parseManifest, parseRequest, type FrameManifest, type Permission } from "./protocol";

const PKG = "tts_webui_extension.kokoro";

const setup = (permissions: Permission[], extra: Partial<FrameManifest> = {}, fetchImpl?: typeof fetch) => {
  const actions = {
    resize: vi.fn(),
    toast: vi.fn(),
    playAudio: vi.fn(),
    navigate: vi.fn(),
  } satisfies HostActions;
  let store: Record<string, string> = {};
  const kv = { load: () => store, save: (r: Record<string, string>) => (store = r) };
  const bridge = createBridge({
    manifest: { id: "f", title: "F", permissions, engine: PKG, ...extra },
    actions,
    kv,
    fetch: fetchImpl,
  });
  const call = (method: string, params: Record<string, unknown> = {}, id = 1) => bridge.handle({ id, method, params });
  return { actions, call, bridge };
};

describe("parseRequest", () => {
  it("takes a well-formed request", () => {
    expect(parseRequest({ id: 1, method: "ui.resize", params: { height: 10 } })).toEqual({ id: 1, method: "ui.resize", params: { height: 10 } });
    expect(parseRequest({ id: "a", method: "ui.resize" })?.params).toEqual({});
  });
  it("refuses everything else", () => {
    for (const bad of [null, 5, "x", [], {}, { id: 1 }, { id: {}, method: "ui.resize" }, { id: 1, method: "nope" }, { id: 1, method: "toString" },
      { id: 1, method: "__proto__" }, { id: 1, method: "ui.resize", params: [] }, { id: "x".repeat(65), method: "ui.resize" }]) {
      expect(parseRequest(bad)).toBeNull();
    }
  });
  it("refuses a message that is too large", () => {
    expect(parseRequest({ id: 1, method: "ui.toast", params: { description: "x".repeat(LIMITS.messageBytes + 1) } })).toBeNull();
  });
});

describe("parseManifest", () => {
  it("accepts a manifest and drops a repeated permission", () => {
    const r = parseManifest({ id: "a.b-c_1", title: "T", permissions: ["toast", "toast"] });
    expect(r.ok && r.manifest.permissions).toEqual(["toast"]);
  });
  it("refuses an unknown permission, a bad id and engine without a package", () => {
    expect(parseManifest({ id: "a", title: "T", permissions: ["root"] }).ok).toBe(false);
    expect(parseManifest({ id: "../a", title: "T", permissions: [] }).ok).toBe(false);
    expect(parseManifest({ id: "a", title: "T", permissions: ["engine"] }).ok).toBe(false);
    expect(parseManifest({ id: "a", title: "", permissions: [] }).ok).toBe(false);
    expect(parseManifest("x").ok).toBe(false);
  });
});

describe("enginePath", () => {
  it("allows paths under the engine, with a query", () => {
    expect(enginePath(PKG, `/${PKG}/config`)).toBe(`/${PKG}/config`);
    expect(enginePath(PKG, `/${PKG}/gradio_api/call/x?a=1&b=%20`)).toBe(`/${PKG}/gradio_api/call/x?a=1&b=%20`);
    expect(enginePath(PKG, `/${PKG}/`)).toBe(`/${PKG}/`);
  });
  it("refuses every way out of the prefix", () => {
    const bad = [
      "/api/go-data/extensions/install",
      `/${PKG}`, // no slash after the package
      `/${PKG}x/a`,
      `/${PKG}/../api/x`,
      `/${PKG}/./x`,
      `/${PKG}/%2e%2e/api`,
      `/${PKG}/%2E%2e/api`,
      `/${PKG}/a%2fb`,
      `/${PKG}/a%5cb`,
      `/${PKG}/a\\b`,
      `/${PKG}//x`,
      `//evil.example/${PKG}/x`,
      `https://evil.example/${PKG}/x`,
      `/${PKG}/x#frag`,
      `/${PKG}/x\ny`,
      `/${PKG}/%00`,
      "",
      null,
      5,
    ];
    for (const p of bad) expect(enginePath(PKG, p), String(p)).toBeNull();
  });
  it("needs a dotted package, so a bare word cannot be a host path", () => {
    expect(isEnginePackage("api")).toBe(false);
    expect(isEnginePackage("react")).toBe(false);
    expect(isEnginePackage("a.b")).toBe(true);
    expect(enginePath("api", "/api/x")).toBeNull();
  });
});

describe("navPath", () => {
  it("allows the app's pages", () => {
    for (const p of ["/", "/react/text-to-speech/kokoro", "/tools/gpu_info", "/outputs", "/outputs/x?id=1", "/react/a/"]) expect(navPath(p), p).toBe(p);
  });
  it("refuses APIs, files, other hosts and tricks", () => {
    for (const p of ["/api/health", "/file-input-cache/x", "//evil.example/", "https://evil.example", "javascript:alert(1)", "/react/../api/x",
      "/react/%2e%2e/api", "/react//x", "/outputsx", "react/x", "/react/x#y", "/tools\\x", "", 5]) expect(navPath(p), String(p)).toBeNull();
  });
});

describe("permissions", () => {
  it("a call without its permission does nothing", async () => {
    const { call, actions } = setup([]);
    for (const [m, p] of [["ui.toast", { description: "x" }], ["audio.play", { url: "data:audio/wav;base64,AA==" }], ["nav.go", { path: "/" }],
      ["storage.get", { key: "a" }], ["storage.set", { key: "a", value: "b" }], ["engine.fetch", { path: `/${PKG}/config` }]] as const) {
      const r = await call(m, p);
      expect(r).toMatchObject({ ok: false });
      expect((r as { error: string }).error).toMatch(/permission denied/);
    }
    expect(actions.toast).not.toHaveBeenCalled();
    expect(actions.playAudio).not.toHaveBeenCalled();
    expect(actions.navigate).not.toHaveBeenCalled();
  });
  it("answers an unknown method or garbage with nothing", async () => {
    const { bridge } = setup(["toast"]);
    expect(await bridge.handle({ id: 1, method: "constructor" })).toBeNull();
    expect(await bridge.handle("hello")).toBeNull();
  });
});

describe("ui", () => {
  it("resize is always allowed and clamped", async () => {
    const { call, actions } = setup([]);
    await call("ui.resize", { height: 1e9 });
    await call("ui.resize", { height: -5 });
    await call("ui.resize", { height: 300.4 });
    expect(actions.resize.mock.calls.map((c) => c[0])).toEqual([LIMITS.maxHeight, LIMITS.minHeight, 300]);
    expect(await call("ui.resize", { height: "tall" })).toMatchObject({ ok: false });
    expect(await call("ui.resize", { height: NaN })).toMatchObject({ ok: false });
  });
  it("toast clamps its text", async () => {
    const { call, actions } = setup(["toast"]);
    await call("ui.toast", { description: "y".repeat(5000), kind: "error" });
    expect(actions.toast.mock.calls[0][0].description).toHaveLength(LIMITS.toastText);
    expect(actions.toast.mock.calls[0][0].kind).toBe("error");
    expect(await call("ui.toast", { description: 5 })).toMatchObject({ ok: false });
  });
});

describe("audio.play", () => {
  it("plays audio data and engine paths only", async () => {
    const { call, actions } = setup(["audio"]);
    expect(await call("audio.play", { url: "data:audio/wav;base64,AAAA" })).toMatchObject({ ok: true });
    expect(await call("audio.play", { url: `/${PKG}/file=out.wav` })).toMatchObject({ ok: true });
    expect(actions.playAudio).toHaveBeenCalledTimes(2);
    for (const url of ["data:text/html;base64,PHNjcmlwdD4=", "data:audio/wav,not-base64", "https://evil.example/a.wav", "/api/x", "javascript:alert(1)", `/${PKG}/../x`]) {
      expect(await call("audio.play", { url }), url).toMatchObject({ ok: false });
    }
    expect(actions.playAudio).toHaveBeenCalledTimes(2);
  });
});

describe("storage", () => {
  it("keeps, returns and deletes values, within a quota", async () => {
    const { call } = setup(["storage"]);
    expect(await call("storage.get", { key: "a" })).toMatchObject({ ok: true, result: null });
    await call("storage.set", { key: "a", value: "1" });
    expect(await call("storage.get", { key: "a" })).toMatchObject({ result: "1" });
    await call("storage.set", { key: "a", value: null });
    expect(await call("storage.get", { key: "a" })).toMatchObject({ result: null });
    await call("storage.set", { key: "big", value: "x".repeat(LIMITS.storageBytes - 10) });
    expect(await call("storage.set", { key: "more", value: "x".repeat(100) })).toMatchObject({ ok: false });
    expect(await call("storage.get", { key: "big" })).toMatchObject({ ok: true });
  });
  it("does not let a key reach the prototype", async () => {
    const { call } = setup(["storage"]);
    for (const key of ["__proto__", "constructor", "toString"]) {
      expect(await call("storage.get", { key })).toMatchObject({ result: null });
    }
    // and __proto__ is an ordinary key to keep a value under
    await call("storage.set", { key: "__proto__", value: "mine" });
    expect(await call("storage.get", { key: "__proto__" })).toMatchObject({ result: "mine" });
  });
});

describe("engine.fetch", () => {
  const reply = (body: string, init: ResponseInit = {}) => vi.fn(async () => new Response(body, { status: 200, headers: { "content-type": "application/json" }, ...init }));

  it("fetches under the engine without the host's cookies and never follows a redirect", async () => {
    const f = reply('{"a":1}');
    const { call } = setup(["engine"], {}, f as unknown as typeof fetch);
    const r = await call("engine.fetch", { path: `/${PKG}/config`, responseType: "json" });
    expect(r).toMatchObject({ ok: true, result: { status: 200, body: { a: 1 } } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/${PKG}/config`);
    expect(init).toMatchObject({ method: "GET", credentials: "omit", redirect: "error" });
  });
  it("posts a body with an allowed header", async () => {
    const f = reply("ok", { headers: { "content-type": "text/plain" } });
    const { call } = setup(["engine"], {}, f as unknown as typeof fetch);
    const r = await call("engine.fetch", { path: `/${PKG}/x`, method: "POST", body: "hi", headers: { "Content-Type": "text/plain" } });
    expect(r).toMatchObject({ ok: true, result: { body: "ok" } });
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1]).toMatchObject({ method: "POST", body: "hi", headers: { "content-type": "text/plain" } });
  });
  it("returns binary as a data URL", async () => {
    const f = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/wav" } }));
    const { call } = setup(["engine"], {}, f as unknown as typeof fetch);
    expect(await call("engine.fetch", { path: `/${PKG}/a.wav`, responseType: "dataUrl" })).toMatchObject({ result: { body: "data:audio/wav;base64,AQID" } });
  });
  it("refuses a path outside the engine and calls nothing", async () => {
    const f = reply("{}");
    const { call } = setup(["engine"], {}, f as unknown as typeof fetch);
    for (const path of ["/api/go-data/extensions/install", "/api/health", `/${PKG}/../api/x`, "https://evil.example/x", `/${PKG}x/`]) {
      expect(await call("engine.fetch", { path }), path).toMatchObject({ ok: false });
    }
    expect(f).not.toHaveBeenCalled();
  });
  it("refuses other methods, headers, bodies on GET and odd response types", async () => {
    const f = reply("{}");
    const { call } = setup(["engine"], {}, f as unknown as typeof fetch);
    const p = `/${PKG}/x`;
    expect(await call("engine.fetch", { path: p, method: "DELETE" })).toMatchObject({ ok: false });
    expect(await call("engine.fetch", { path: p, method: "PUT", body: "x" })).toMatchObject({ ok: false });
    expect(await call("engine.fetch", { path: p, headers: { cookie: "a=b" } })).toMatchObject({ ok: false });
    expect(await call("engine.fetch", { path: p, headers: { authorization: "x" } })).toMatchObject({ ok: false });
    expect(await call("engine.fetch", { path: p, headers: { accept: "a\r\nX: y" } })).toMatchObject({ ok: false });
    expect(await call("engine.fetch", { path: p, body: "x" })).toMatchObject({ ok: false });
    expect(await call("engine.fetch", { path: p, method: "POST", body: { a: 1 } })).toMatchObject({ ok: false });
    expect(await call("engine.fetch", { path: p, responseType: "blob" })).toMatchObject({ ok: false });
    expect(f).not.toHaveBeenCalled();
  });
  it("refuses a frame whose manifest has no engine, and a response that is too large", async () => {
    const { call } = setup(["engine"], { engine: undefined });
    expect(await call("engine.fetch", { path: `/${PKG}/x` })).toMatchObject({ ok: false });
    const big = vi.fn(async () => new Response("x", { headers: { "content-length": String(LIMITS.fetchResponseBytes + 1) } }));
    const s = setup(["engine"], {}, big as unknown as typeof fetch);
    expect(await s.call("engine.fetch", { path: `/${PKG}/x` })).toMatchObject({ ok: false });
  });
  it("answers a network error without the details", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("Failed to fetch http://127.0.0.1:9/secret");
    });
    const { call } = setup(["engine"], {}, f as unknown as typeof fetch);
    expect(await call("engine.fetch", { path: `/${PKG}/x` })).toEqual({ id: 1, ok: false, error: "the request failed" });
  });
});

describe("nav.go", () => {
  it("goes to app pages only", async () => {
    const { call, actions } = setup(["nav"]);
    expect(await call("nav.go", { path: "/react/text-to-speech/kokoro" })).toMatchObject({ ok: true });
    expect(await call("nav.go", { path: "/api/health" })).toMatchObject({ ok: false });
    expect(actions.navigate).toHaveBeenCalledTimes(1);
  });
});
