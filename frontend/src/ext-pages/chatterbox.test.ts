// @vitest-environment node
// The Chatterbox extension page (examples/ext-page-chatterbox-react): the built-in Chatterbox page in the page format. It must pass as an
// untrusted page for its record and send what the built-in page sends to the same host route.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { defaultChatterboxParams } from "../tabs/ChatterboxParams";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-chatterbox-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/chatterbox-tts/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

function run(answer: unknown) {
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
      return { ok: true, status: 200, statusText: "", text: async () => JSON.stringify(answer) } as Response;
    }) as unknown as typeof fetch,
  };
  return { box, page, ...makeActions(deps) };
}

describe("the Chatterbox extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
    expect(built.page.calls.host).toEqual([]);
    expect(built.page.history).toBe("chatterbox-tts");
  });

  it("starts from the built-in page's defaults, under the same names (an unset reference audio is null)", () => {
    expect(built.page.state).toEqual({ ...defaultChatterboxParams, audio_prompt_path: null });
  });

  it("has the built-in page's ranges, models, languages and backends", () => {
    const range = (bind: string) => { const n = find(built.page.root, (x) => x.type === "Slider" && x.props?.bind === bind); return [n.props.min, n.props.max, n.props.step]; };
    expect(range("exaggeration")).toEqual([0, 2, 0.05]);
    expect(range("cfg_weight")).toEqual([0, 1, 0.05]);
    expect(range("temperature")).toEqual([0.05, 5, 0.05]);
    expect(range("desired_length")).toEqual([10, 1000, 10]);
    expect(range("max_cache_len")).toEqual([200, 1500, 100]);
    const opts = (bind: string, type = "Radio") => find(built.page.root, (n) => n.type === type && n.props?.bind === bind).props.options.map((o: any) => o.value);
    expect(opts("model_name")).toEqual(["just_a_placeholder", "multilingual"]);
    expect(opts("language_id", "Select")).toHaveLength(23);
    expect(opts("generate_token_backend")).toHaveLength(6);
    expect(find(built.page.root, (n) => n.type === "FileInput" && n.props?.bind === "audio_prompt_path")).toBeTruthy();
    expect(find(built.page.root, (n) => n.type === "SeedInput").props.randomBind).toBe("use_random_seed");
  });

  it("Generate sends what the built-in page sends (no use_random_seed) to the same route, and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, metadata: { ...defaultChatterboxParams, text: "hi", seed: 5 }, folder_root: "r" };
    const h = run(answer);
    await h.generate({ ...h.box.state, text: "hi", seed: 5 });
    expect(h.box.calls[0].url).toBe("/api/gradio/chatterbox_tts");
    const { use_random_seed: _r, audio_prompt_path: _a, ...expected } = { ...defaultChatterboxParams, text: "hi", seed: 5 };
    expect(h.box.calls[0].body).toEqual({ ...expected, audio_prompt_path: null });
    expect(Object.keys(h.box.calls[0].body)).not.toContain("use_random_seed");
    expect(h.box.history).toEqual([answer]);
  });

  it("Unload sends an empty body to the unload route", async () => {
    const h = run(null);
    const unload = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "ext:unload_model");
    await h.runAction(unload.props.onClick);
    expect(h.box.calls).toEqual([{ url: "/api/gradio/chatterbox_unload_model", body: {} }]);
  });

  it("History cards are labelled by the text", () => {
    expect(find(built.page.root, (n) => n.type === "History").props.labelKey).toBe("text");
  });
});
