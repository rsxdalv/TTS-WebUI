// @vitest-environment node
// The Tortoise extension page (examples/ext-page-tortoise), built the way the installer builds it and run against the app's
// own checks: it must pass as an untrusted page for its record, the presets must set the three sliders, and a list answer
// from Tortoise (one entry per chunk) must land in the history entry by entry.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-tortoise");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/tortoise-tts/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

const built = await buildPage(path.join(dir, "page.tsx"), { trust: "untrusted" });
const prepared = prepareExtPage(entry, built.page, undefined);

const find = (node: any, pred: (n: any) => boolean): any => {
  if (!node || typeof node !== "object") return undefined;
  if (pred(node)) return node;
  for (const c of node.children ?? []) {
    const f = find(c, pred);
    if (f) return f;
  }
  return undefined;
};

function run(answer: (url: string) => unknown = () => []) {
  if (!prepared.ok) throw new Error(prepared.reasons.join("; "));
  const page = built.page as Page;
  const box = { state: { ...(page.state as Record<string, any>) }, history: [] as any[], data: {} as Record<string, unknown>, calls: [] as Array<{ url: string; body: any }>, error: "" };
  const deps: ActionDeps = {
    page,
    options: prepared.options,
    getState: () => box.state,
    getData: () => box.data,
    setState: (u) => (box.state = u(box.state)),
    replaceState: (s) => (box.state = s),
    setHistory: (u) => (box.history = u(box.history)),
    setData: (u) => (box.data = u(box.data)),
    setError: (m) => (box.error = m),
    fetch: (async (url: string, init: RequestInit) => {
      box.calls.push({ url, body: init.body ? JSON.parse(init.body as string) : undefined });
      return { ok: true, status: 200, statusText: "", text: async () => JSON.stringify(answer(url)) } as Response;
    }) as unknown as typeof fetch,
  };
  return { box, page, ...makeActions(deps) };
}

describe("the Tortoise extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]); // the lightest tier: no sandboxed code
    expect(built.page.history).toBe("tortoise-tts"); // its own history, not the built-in Tortoise page's
  });

  it("maps its functions only to the host's one-call Tortoise routes (and the confined folder opener)", () => {
    if (!prepared.ok) throw new Error("not prepared");
    for (const fn of ["generate", "speakers", "models", "unload_model"]) expect(prepared.options.resolveExt(fn)?.url).toMatch(/^\/api\/gradio\/tortoise/);
    expect(prepared.options.resolveExt("open_folder")?.url).toBe("/api/gradio/open_folder");
  });

  it("has the built-in page's pieces: a tokenizer upload, folder buttons, preset icons, the split button and a generation name", () => {
    const page = built.page as Page;
    expect(find(page.root, (n) => n.type === "FileInput" && n.props?.bind === "tokenizer")?.props.accept).toBe(".json");
    const folders = JSON.stringify(page.root).match(/"path":"'[a-z/]+'"/g);
    expect(folders).toEqual([`"path":"'data/models/tortoise'"`, `"path":"'voices/tortoise'"`]);
    expect(find(page.root, (n) => n.type === "Radio" && n.props?.bind === "preset").props.options.map((o: any) => o.icon)).toEqual(["minus", "activity", "audio-waveform", "audio-lines"]);
    expect(find(page.root, (n) => n.type === "TextInput" && n.props?.bind === "generation_name")).toBeTruthy();
    expect(page.calls.host).toEqual(["state.patch", "text.split"]);
  });

  it("the split button puts the prompt into lines and turns on per-line generation", async () => {
    const h = run();
    const split = find(h.page.root, (n) => n.type === "Button" && JSON.stringify(n.props?.onClick).includes("text.split"));
    h.box.state = { ...h.box.state, text: "First sentence here. Second sentence follows it! " + "x ".repeat(300), split_prompt: false };
    await h.runAction(split.props.onClick);
    expect(h.box.error).toBe("");
    expect(h.box.state.text).toContain("\n");
    expect(h.box.state.split_prompt).toBe(true);
  });

  it("the folder buttons send the path the built-in page sends", async () => {
    const h = run(() => null);
    for (const [path] of [["data/models/tortoise"], ["voices/tortoise"]]) {
      const b = find(h.page.root, (n) => n.type === "Button" && JSON.stringify(n.props?.onClick).includes(path));
      await h.runAction(b.props.onClick);
    }
    expect(h.box.calls).toEqual([
      { url: "/api/gradio/open_folder", body: { path: "data/models/tortoise" } },
      { url: "/api/gradio/open_folder", body: { path: "voices/tortoise" } },
    ]);
  });

  it("a preset sets samples, diffusion iterations and cond free, as the built-in page does", async () => {
    const h = run();
    const radio = find(h.page.root, (n) => n.type === "Radio" && n.props?.bind === "preset");
    for (const [preset, expected] of [
      ["ultra_fast", [16, 30, false]],
      ["fast", [96, 80, true]],
      ["standard", [256, 200, true]],
      ["high_quality", [256, 400, true]],
    ] as const) {
      h.box.state = { ...h.box.state, preset };
      await h.runAction(radio.props.onChange);
      expect([h.box.state.samples, h.box.state.diffusion_iterations, h.box.state.cond_free]).toEqual(expected);
    }
    expect(h.box.error).toBe("");
  });

  it("loads its menus with no body, and the Refresh button reloads them through `refresh`", async () => {
    const h = run((url) => (url.endsWith("voices") ? ["random", "train_dotrice"] : ["Default"]));
    await h.loadData("speakers");
    await h.loadData("models");
    expect(h.box.data).toEqual({ speakers: ["random", "train_dotrice"], models: ["Default"] });
    expect(h.box.calls.map((c) => c.body)).toEqual([{}, {}]); // `refresh` is omitted: Gradio refuses a key it does not know
    const refresh = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.args?.refresh);
    await h.runAction(refresh.props.onClick);
    expect(h.box.state.refresh).toBe(1);
    expect(built.page.data.speakers.deps).toEqual(["refresh"]);
  });

  it("Generate sends the settings Tortoise takes and files each chunk in the history", async () => {
    const h = run(() => [{ audio: { data: "/a1.wav" }, bundle_name: "b" }, { audio: { data: "/a2.wav" }, bundle_name: "b" }]);
    h.box.history = [{ audio: { data: "/old.wav" } }];
    await h.generate({ ...h.box.state, seed: 7 });
    expect(h.box.calls[0].url).toBe("/api/gradio/tortoise");
    expect(h.box.calls[0].body).toMatchObject({ text: "Howdy!", speaker: "random", seed: 7, samples: 16, model: "Default", tokenizer: "" });
    expect(Object.keys(h.box.calls[0].body)).not.toContain("refresh");
    expect(h.box.history.map((i) => i.audio.data)).toEqual(["/a1.wav", "/a2.wav", "/old.wav"]);
  });

  it("Unload sends an empty body, which the engine route needs", async () => {
    const h = run(() => null);
    const unload = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "ext:unload_model");
    await h.runAction(unload.props.onClick);
    expect(h.box.calls).toEqual([{ url: "/api/gradio/tortoise_unload_model", body: {} }]);
  });
});
