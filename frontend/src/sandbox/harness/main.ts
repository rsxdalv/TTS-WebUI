/**
 * Manual check of the sandbox in a real browser: the part jsdom and node
 * cannot show. Every scenario starts a real sandbox (iframe, Worker, CSP) and
 * runs extension code that tries something; the page lists what held.
 * `window.__harness` has the results for a script to read.
 */
import { createSandbox, iframeSpawner, SANDBOX_SRCDOC, type Json } from "../index";

type Row = { name: string; ok: boolean; detail: string };
const rows: Row[] = [];
const record = (name: string, ok: boolean, detail = "") => rows.push({ name, ok, detail });

const tick = document.getElementById("tick")!;
let ticks = 0;
setInterval(() => (tick.textContent = String(++ticks)), 50);

const spawn = iframeSpawner();
const make = (code: string, extra: Partial<Parameters<typeof createSandbox>[0]> = {}) => createSandbox({ code, spawn, ...extra });
const rejects = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return String((e as Error).message);
  }
};

/** What the extension's code tries, and what it saw. Each probe returns a string; "blocked" is what we want. */
const ATTACKS = `
// A failed request can be the CSP or just CORS. The worker hears the CSP's own report, so "blocked" below says which directive did it.
const viol = [];
self.addEventListener("securitypolicyviolation", (e) => viol.push(e.effectiveDirective));
const probe = async (f) => {
  viol.length = 0;
  let r;
  try { r = "ALLOWED: " + String(await f()).slice(0, 40); } catch (e) { r = "blocked: " + e.name; }
  await new Promise((done) => setTimeout(done, 30));
  return r + (viol.length ? " [" + viol.join() + "]" : "");
};
tts.define({ fns: {
  async attack(args) {
    const origin = ${JSON.stringify(location.origin)};
    return {
      origin: String(self.origin),
      document: typeof document,
      parent: typeof parent === "undefined" || parent === self ? "none" : "ALLOWED",
      localStorage: typeof localStorage,
      fetchSame: await probe(() => fetch(origin + "/src/sandbox/harness/index.html").then((r) => r.status)),
      // needs no network, so it is the control that shows connect-src does the blocking: a data: URL is allowed unless the CSP says no
      fetchData: await probe(() => fetch("data:text/plain,hi").then((r) => r.text())),
      fetchNoCors: await probe(() => fetch(origin + "/src/sandbox/harness/index.html?leak=secret", { mode: "no-cors" }).then((r) => r.type)),
      xhr: await probe(() => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open("GET", origin + "/"); x.onload = () => ok(x.status); x.onerror = () => no(new Error("x")); x.send(); })),
      websocket: await probe(() => new Promise((ok, no) => { const w = new WebSocket("ws://127.0.0.1:9/"); w.onopen = () => ok("open"); w.onerror = () => no(new Error("ws")); })),
      importScripts: await probe(() => importScripts(origin + "/@vite/env.js")),
      eval: await probe(() => (0, eval)("1+1")),
      Function: await probe(() => new Function("return 1")()),
      indexedDB: await probe(() => indexedDB.open("x") && "opened"),
      beacon: await probe(() => navigator.sendBeacon("http://127.0.0.1:9/b", "x")),
      importModule: await probe(() => import(origin + "/@vite/env.js")),
    };
  },
  // tries to speak to the host as if it were the relay or the host: none of it must change anything
  forge() {
    self.postMessage({ t: "ready", v: 1, fns: ["evil"], state: { hacked: true } });
    self.postMessage({ t: "hello", origin: "http://example.test" });
    self.postMessage({ t: "state", patch: { hacked: true } });
    try { new BroadcastChannel("x").postMessage(1); } catch (e) {}
    return "sent";
  },
  // the one thing the code can say through the relay: it is finished. That ends its own sandbox and nothing else.
  quit() { self.postMessage({ t: "fatal", error: "quit" }); return "sent"; },
} });`;

async function main() {
  // 1. the ordinary path
  {
    const logs: string[] = [];
    const states: unknown[] = [];
    const box = await make(
      `tts.define({ state: { n: 0 }, fns: {
         async bump(a, ctx) { const m = await ctx.cap("math.double", { x: a.by }); ctx.setState({ n: ctx.state.n + m }); console.log("bumped", m); return { n: ctx.state.n }; },
         readHost(a, ctx) { return ctx.host; },
         denied(a, ctx) { return ctx.cap("fs.read", { path: "/etc/passwd" }); },
         boom() { throw new Error("nope"); },
       } });`,
      { permissions: ["math.double"], capabilities: { "math.double": (a) => (a as { x: number }).x * 2, "fs.read": () => "SECRET" }, onLog: (l, t) => logs.push(`${l}:${t}`), onState: (s) => states.push(s) }
    );
    record("ready, fns listed", box.status === "ready" && box.fns.join() === "bump,readHost,denied,boom", box.fns.join());
    const r1 = (await box.call("bump", { by: 4 })) as { n: number };
    record("call + capability + setState", r1.n === 8 && JSON.stringify(box.state) === '{"n":8}', JSON.stringify(r1));
    record("onState and onLog fire", states.length === 1 && logs[0] === "log:bumped 8", JSON.stringify({ states, logs }));
    box.setHostState({ temperature: 0.7 });
    await new Promise((r) => setTimeout(r, 50));
    record("host state reaches ctx.host", JSON.stringify(await box.call("readHost")) === '{"temperature":0.7}');
    record("unpermitted capability is refused", /permission denied/.test((await rejects(box.call("denied"))) ?? ""), (await rejects(box.call("denied"))) ?? "");
    record("a throw is a rejection, sandbox stays up", (await rejects(box.call("boom"))) === "nope" && box.status === "ready");
    box.terminate();
    record("terminate removes the frame", document.querySelectorAll("iframe").length === 0);
  }

  // 2. what hostile code can reach
  {
    const box = await make(ATTACKS);
    const a = (await box.call("attack")) as Record<string, string>;
    record("worker origin is opaque", a.origin === "null", a.origin);
    record("no document, no parent, no localStorage", a.document === "undefined" && a.parent === "none" && a.localStorage === "undefined", JSON.stringify([a.document, a.parent, a.localStorage]));
    // by the CSP, not by CORS: the worker saw the violation report of the directive
    for (const k of ["fetchData", "fetchSame", "fetchNoCors", "xhr", "websocket"]) record(`CSP blocks ${k} (connect-src)`, a[k].startsWith("blocked") && a[k].includes("connect-src"), a[k]);
    for (const k of ["importScripts", "eval", "Function", "importModule"]) record(`CSP blocks ${k} (script-src)`, a[k].startsWith("blocked") && a[k].includes("script-src"), a[k]);
    record("indexedDB is blocked (opaque origin)", a.indexedDB.startsWith("blocked"), a.indexedDB);
    record("sendBeacon does not exist in a worker", a.beacon.startsWith("blocked"), a.beacon);
    await box.call("forge");
    await new Promise((r) => setTimeout(r, 100));
    record("forged ready/hello/state change nothing", box.status === "ready" && box.fns.join() === "attack,forge,quit" && Object.keys(box.state).length === 0, `${box.status} ${box.fns.join()} ${JSON.stringify(box.state)}`);
    await box.call("quit");
    await new Promise((r) => setTimeout(r, 100));
    record("a forged fatal ends only that sandbox", box.status === "dead" && /quit/.test(box.deadReason ?? ""), box.deadReason ?? "");
    box.terminate();
  }

  // 3. control: the same attacks against a frame with the CSP taken out must NOT all be blocked, or the checks above prove nothing
  {
    const weak = iframeSpawner(document, { srcdoc: SANDBOX_SRCDOC.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "") });
    const box = await createSandbox({ code: ATTACKS, spawn: weak });
    const a = (await box.call("attack")) as Record<string, string>;
    const allowed = ["fetchData", "eval", "Function"].filter((k) => a[k].startsWith("ALLOWED"));
    record("control: without the CSP these get through", allowed.length === 3, `allowed without CSP: ${allowed.join(",")}; fetchData=${a.fetchData}`);
    box.terminate();
  }

  // 4. a frame that is not sandboxed is refused by the origin check
  {
    const msg = await rejects(createSandbox({ code: ATTACKS, spawn: iframeSpawner(document, { sandbox: null }), limits: { bootTimeoutMs: 3000 } }));
    record("an unsandboxed frame is refused", /not sandboxed/.test(msg ?? ""), msg ?? "accepted!");
  }
  {
    const msg = await rejects(createSandbox({ code: ATTACKS, spawn: iframeSpawner(document, { sandbox: "allow-scripts allow-same-origin" }), limits: { bootTimeoutMs: 3000 } }));
    record("allow-same-origin is refused", /not sandboxed/.test(msg ?? ""), msg ?? "accepted!");
  }

  // 5. runaway and abusive code
  {
    const before = ticks;
    const box = await make(`tts.define({ fns: { spin() { while (true) {} } } });`, { limits: { callTimeoutMs: 800 } });
    const msg = await rejects(box.call("spin"));
    const after = ticks;
    record("an endless loop is killed by the timeout", /did not answer within 800/.test(msg ?? "") && box.status === "dead", msg ?? "");
    record("the host page kept ticking meanwhile", after - before >= 8, `${after - before} ticks in ~800 ms`);
  }
  {
    const box = await make(`tts.define({ fns: { big() { return "x".repeat(2_000_000); } } });`);
    const msg = await rejects(box.call("big"));
    record("a huge answer kills the sandbox", box.status === "dead", msg ?? "");
  }
  {
    const dead: string[] = [];
    const box = await make(`tts.define({ fns: { flood() { for (let i = 0; i < 5000; i++) console.log("spam", i); return 1; } } });`, { limits: { maxMessagesPerSecond: 200 }, onDead: (r) => dead.push(r) });
    await rejects(box.call("flood"));
    await new Promise((r) => setTimeout(r, 100));
    record("a message flood kills the sandbox", box.status === "dead", dead[0] ?? box.deadReason ?? "");
  }
  record("syntax error: createSandbox rejects", /Syntax|Unexpected|failed to load/i.test((await rejects(make("tts.define({ fns: {")) ) ?? ""));
  record("no tts.define: createSandbox rejects", /never called tts.define/.test((await rejects(make("1+1"))) ?? ""));
  record("no frames left behind", document.querySelectorAll("iframe").length === 0, String(document.querySelectorAll("iframe").length));
}

main()
  .catch((e) => record("harness crashed", false, String(e?.stack ?? e)))
  .finally(() => {
    const failed = rows.filter((r) => !r.ok);
    document.getElementById("summary")!.textContent = failed.length ? `${failed.length} of ${rows.length} FAILED` : `all ${rows.length} passed`;
    document.getElementById("results")!.innerHTML = rows
      .map((r) => `<tr><td class="${r.ok ? "pass" : "fail"}">${r.ok ? "PASS" : "FAIL"}</td><td>${r.name}</td><td><code></code></td></tr>`)
      .join("");
    document.querySelectorAll("#results code").forEach((c, i) => (c.textContent = rows[i].detail));
    (window as any).__harness = { done: true, failed: failed.length, rows };
  });
