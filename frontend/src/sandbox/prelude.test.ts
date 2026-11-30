// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { MessageChannel as NodeChannel } from "node:worker_threads";
import { describe, expect, it } from "vitest";
import prelude from "./worker-prelude.js?raw";

/**
 * The guest runtime (worker-prelude.js) plus an extension's code, run in node with a stand-in for the Worker's `self`,
 * and the host played by the test over a real MessageChannel. What the browser harness shows about isolation is not
 * here; this is about what the guest does: the messages it sends and how it answers.
 */
function startGuest(code: string) {
  const handlers: Record<string, Function[]> = {};
  const self: any = { addEventListener: (t: string, f: Function) => (handlers[t] ??= []).push(f), postMessage: () => {}, onmessage: null };
  const fatal: unknown[] = [];
  self.postMessage = (m: unknown) => fatal.push(m);
  // in a Worker `self` is the global scope, so `tts` is a bare global there; here it is read off the stand-in
  new Function("self", "console", prelude + "\n;\nvar tts = self.tts;\n" + code)(self,{ log() {}, info() {}, debug() {}, warn() {}, error() {} });
  const ch = new NodeChannel();
  const got: any[] = [];
  ch.port1.on("message", (m: any) => got.push(m));
  self.onmessage({ data: { port: ch.port2 } });
  const send = (m: unknown) => ch.port1.postMessage(m);
  const until = async (cond: () => boolean, ms = 1000) => {
    const end = Date.now() + ms;
    while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 2));
    if (!cond()) throw new Error("timed out; got " + JSON.stringify(got.slice(-6)));
  };
  let nextId = 0;
  const call = async (fn: string, args: unknown, answerCaps?: (name: string, args: any) => unknown) => {
    const id = ++nextId;
    send({ t: "call", id, fn, args });
    for (;;) {
      await until(() => got.some((m) => (m.t === "result" && m.id === id) || (m.t === "cap" && !m.answered)));
      const cap = got.find((m) => m.t === "cap" && !m.answered);
      if (cap) {
        cap.answered = true;
        if (!answerCaps) throw new Error("unexpected capability call " + JSON.stringify(cap));
        try {
          send({ t: "cap-result", id: cap.id, ok: true, value: answerCaps(cap.name, cap.args) });
        } catch (e) {
          send({ t: "cap-result", id: cap.id, ok: false, error: (e as Error).message });
        }
        continue;
      }
      return got.find((m) => m.t === "result" && m.id === id);
    }
  };
  return { self, got, send, until, call, fatal, close: () => (ch.port1.close(), ch.port2.close()) };
}

describe("the guest runtime", () => {
  it("says ready with the functions and the starting state", async () => {
    const g = startGuest(`tts.define({ state: { a: 1 }, fns: { f() { return 1; }, g() {} } });`);
    await g.until(() => g.got.some((m) => m.t === "ready"));
    expect(g.got[0]).toEqual({ t: "ready", v: 1, fns: ["f", "g"], state: { a: 1 } });
    g.close();
  });

  it("answers calls, with undefined as null and a throw as an error", async () => {
    const g = startGuest(`tts.define({ fns: { none() {}, boom() { throw new Error("nope"); }, echo(a) { return { got: a }; } } });`);
    await g.until(() => g.got.some((m) => m.t === "ready"));
    expect(await g.call("none", null)).toMatchObject({ ok: true, value: null });
    expect(await g.call("boom", null)).toMatchObject({ ok: false, error: "nope" });
    expect(await g.call("echo", { x: [1] })).toMatchObject({ ok: true, value: { got: { x: [1] } } });
    expect(await g.call("missing", null)).toMatchObject({ ok: false, error: expect.stringContaining("no function") });
    g.close();
  });

  it("runs init once, after ready, and what it sets is state", async () => {
    const g = startGuest(`tts.define({ state: { n: 0 }, async init(ctx) { await Promise.resolve(); ctx.setState({ n: 5 }); }, fns: {} });`);
    await g.until(() => g.got.some((m) => m.t === "state"));
    expect(g.got.map((m) => m.t)).toEqual(["ready", "state"]); // ready first: the host is not kept waiting for init
    expect(g.got[1]).toEqual({ t: "state", patch: { n: 5 } });
    g.close();
  });

  it("an init that fails is output, and the logic still answers", async () => {
    const g = startGuest(`tts.define({ async init() { throw new Error("backend down"); }, fns: { f() { return "still here"; } } });`);
    await g.until(() => g.got.some((m) => m.t === "log"));
    expect(g.got.find((m) => m.t === "log")).toMatchObject({ level: "error", text: expect.stringContaining("init failed: backend down") });
    expect(await g.call("f", null)).toMatchObject({ ok: true, value: "still here" });
    g.close();
  });

  it("does not take an init that is not a function, or two defines", () => {
    expect(() => startGuest(`tts.define({ init: 5, fns: {} });`)).toThrow(/init is not a function/);
    expect(() => startGuest(`tts.define({ fns: {} }); tts.define({ fns: {} });`)).toThrow(/twice/);
  });

  it("tells the host when the code defined nothing", async () => {
    const g = startGuest(`1 + 1;`);
    await new Promise((r) => setTimeout(r, 20));
    expect(g.fatal).toEqual([{ t: "fatal", error: "the code never called tts.define" }]);
    g.close();
  });

  it("gives ctx.host the host state and merges setState", async () => {
    const g = startGuest(`tts.define({ state: { a: 1 }, fns: { f(args, ctx) { ctx.setState({ b: 2 }); return { host: ctx.host, state: ctx.state }; } } });`);
    await g.until(() => g.got.some((m) => m.t === "ready"));
    g.send({ t: "host-state", state: { page: "x" } });
    await new Promise((r) => setTimeout(r, 10));
    expect(await g.call("f", null)).toMatchObject({ value: { host: { page: "x" }, state: { a: 1, b: 2 } } });
    g.close();
  });
});

// ------------------------------------------------------------------ the audio.cpp page's own logic

const audiocppLogic = fs.readFileSync(path.join(__dirname, "..", "..", "examples", "ext-page-audiocpp", "logic.js"), "utf8");

/** What GET /api/go-data/audiocpp/status answers (a cut of the real answer: two installed models, one not, and a model with no voices). */
const status = {
  supported: true,
  ready: true,
  detail: "",
  version: "v0.9.6",
  models: [
    { id: "pocket-tts-en", name: "Pocket TTS (English, audio.cpp)", installed: true, voices: ["alba", "cosette", "marius"], default_voice: "alba" },
    { id: "kokoro-82m", name: "Kokoro 82M (audio.cpp)", installed: true, voices: ["af_alloy", "af_heart"], default_voice: "af_heart" },
    { id: "chatterbox-q8-0", name: "Chatterbox Q8_0 GGUF (audio.cpp)", installed: false, voices: null, default_voice: "" },
    { id: "clone-only", name: "A cloning model", installed: true, voices: null, default_voice: "" },
  ],
  server: { running: false, busy: false, models: [] },
};

describe("the audio.cpp page's logic", () => {
  const boot = async (answer: (name: string, args: any) => unknown) => {
    const asked: any[] = [];
    const g = startGuest(audiocppLogic);
    await g.until(() => g.got.some((m) => m.t === "ready"));
    // init asks for the status as soon as the host is connected
    await g.until(() => g.got.some((m) => m.t === "cap"));
    const cap = g.got.find((m) => m.t === "cap");
    asked.push(cap.args);
    cap.answered = true;
    try {
      g.send({ t: "cap-result", id: cap.id, ok: true, value: answer(cap.name, cap.args) });
    } catch (e) {
      g.send({ t: "cap-result", id: cap.id, ok: false, error: (e as Error).message });
    }
    await g.until(() => g.got.some((m) => m.t === "state"));
    const wrapped = (name: string, args: any) => (asked.push(args), answer(name, args));
    return { g, asked, wrapped };
  };

  it("offers the installed models and their voices, from the host's status", async () => {
    const { g } = await boot(() => status);
    const offered = g.got.filter((m) => m.t === "state")[0].patch;
    expect(offered.models).toEqual([
      { value: "pocket-tts-en", label: "Pocket TTS (English, audio.cpp)" },
      { value: "kokoro-82m", label: "Kokoro 82M (audio.cpp)" },
      { value: "clone-only", label: "A cloning model" },
    ]);
    expect(offered.voicesByModel["pocket-tts-en"]).toEqual([{ value: "alba", label: "alba" }, { value: "cosette", label: "cosette" }, { value: "marius", label: "marius" }]);
    expect(offered.voicesByModel["clone-only"]).toEqual([]);
    expect(offered.voicesByModel["chatterbox-q8-0"]).toBeUndefined(); // not installed: not offered
    expect(offered.detail).toBe("");
    g.close();
  });

  it("says why there is nothing to pick: no model installed, audio.cpp unsupported, the host did not answer", async () => {
    const none = await boot(() => ({ ...status, models: status.models.filter((m) => !m.installed) }));
    expect(none.g.got.find((m) => m.t === "state").patch.detail).toMatch(/No audio.cpp model is installed/);
    none.g.close();
    const unsupported = await boot(() => ({ supported: false, detail: "needs a 64-bit build", models: [] }));
    expect(unsupported.g.got.find((m) => m.t === "state").patch.detail).toBe("needs a 64-bit build");
    unsupported.g.close();
    const down = await boot(() => {
      throw new Error("ext:status: the core API is not available");
    });
    expect(down.g.got.find((m) => m.t === "state").patch.detail).toBe("Could not read audio.cpp: ext:status: the core API is not available");
    down.g.close();
  });

  it("picks the model's default voice", async () => {
    const { g } = await boot(() => status);
    expect(await g.call("pick", { model: "kokoro-82m" })).toMatchObject({ value: { state: { voice: "af_heart" } } });
    expect(await g.call("pick", { model: "clone-only" })).toMatchObject({ value: { state: { voice: "" } } });
    expect(await g.call("pick", { model: "no-such" })).toMatchObject({ value: { state: { voice: "" } } });
    g.close();
  });

  it("makes a clip: the audio address, a history item, and working while it runs", async () => {
    const { g, wrapped, asked } = await boot(() => status);
    const out = await g.call("generate", { model: "pocket-tts-en", voice: "alba", text: "Hello" }, (name, args) => {
      expect(name).toBe("ext.call");
      expect(args).toEqual({ fn: "speech", body: { model: "pocket-tts-en", input: "Hello", voice: "alba" } });
      return { folder: "f", wav: "audiocpp/2026-11-30/clip.wav", png: "", json: "", seconds: 1.234, model: "pocket-tts-en", voice: "alba" };
    });
    expect(out.value.state).toEqual({ audio: "/api/webui-generations/audiocpp/2026-11-30/clip.wav", info: "1.2 s, pocket-tts-en, voice alba" });
    expect(out.value.history).toEqual({
      audio: { url: "/api/webui-generations/audiocpp/2026-11-30/clip.wav" },
      metadata: { text: "Hello", model: "pocket-tts-en", voice: "alba", seconds: 1.2 },
    });
    const working = g.got.filter((m) => m.t === "state" && "working" in m.patch).map((m) => m.patch.working);
    expect(working).toEqual([true, false]);
    void wrapped; void asked;
    g.close();
  });

  it("reports a cancelled clip as that, and any other failure as an error; working ends either way", async () => {
    const { g } = await boot(() => status);
    const cancelled = await g.call("generate", { model: "pocket-tts-en", voice: "alba", text: "x" }, () => {
      throw new Error("ext:speech: cancelled");
    });
    expect(cancelled).toMatchObject({ ok: true, value: { state: { info: "Cancelled. Nothing was saved." }, history: null } });
    // the page's host:history.add adds the answer itself when it has no history key: a cancelled clip says history is null
    expect("history" in cancelled.value).toBe(true);
    const failed = await g.call("generate", { model: "pocket-tts-en", voice: "alba", text: "x" }, () => {
      throw new Error("ext:speech: the model is not installed");
    });
    expect(failed).toMatchObject({ ok: false, error: "ext:speech: the model is not installed" });
    expect(g.got.filter((m) => m.t === "state" && "working" in m.patch).map((m) => m.patch.working)).toEqual([true, false, true, false]);
    g.close();
  });

  it("only ever asks the host for status, speech and cancel, through ext.call", async () => {
    const { g } = await boot(() => status);
    await g.call("generate", { model: "pocket-tts-en", voice: "alba", text: "x" }, () => ({ wav: "a.wav", seconds: 1, model: "m", voice: "v" }));
    await g.call("cancel", null, () => ({ cancelled: true }));
    const caps = g.got.filter((m) => m.t === "cap");
    expect(new Set(caps.map((c) => c.name))).toEqual(new Set(["ext.call"]));
    expect(caps.map((c) => c.args.fn)).toEqual(["status", "speech", "cancel"]);
    g.close();
  });
});
