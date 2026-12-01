// @vitest-environment node
// The Magnet extension page (examples/ext-page-magnet-react): the built-in Magnet page in the page format. It must pass as an
// untrusted page for its record and send what the built-in page sends to the same host route.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { initialMagnetParams } from "../tabs/MagnetParams";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-magnet-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/magnet-music/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

describe("the Magnet extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
    expect(built.page.calls.host).toEqual(["state.reset"]);
    expect(record.pkg).toBe("tts_webui_extension.audiocraft");
  });

  it("starts from the built-in page's defaults, under the same names", () => {
    expect(built.page.state).toEqual(initialMagnetParams);
  });

  it("has the built-in page's ranges, the six models and the span arrangement", () => {
    const range = (bind: string) => {
      const s = find(built.page.root, (n) => n.type === "Slider" && n.props?.bind === bind);
      return [s.props.min, s.props.max, s.props.step];
    };
    expect(range("top_k")).toEqual([0, 250, 1]);
    expect(range("top_p")).toEqual([0, 1.5, 0.01]);
    expect(range("temperature")).toEqual([0, 10, 0.01]);
    expect(range("min_cfg_coef")).toEqual([0, 100, 0.1]);
    expect(range("max_cfg_coef")).toEqual([0, 100, 0.1]);
    for (const n of [1, 2, 3, 4]) expect(range(`decoding_steps_${n}`)).toEqual([0, 100, 1]);
    const models = find(built.page.root, (n) => n.type === "Select" && n.props?.bind === "model_name").props.options.map((o: any) => o.value);
    expect(models).toEqual(["facebook/magnet-small-10secs", "facebook/magnet-medium-10secs", "facebook/magnet-small-30secs", "facebook/magnet-medium-30secs", "facebook/audio-magnet-small", "facebook/audio-magnet-medium"]);
    expect(find(built.page.root, (n) => n.type === "Radio" && n.props?.bind === "span_arrangement").props.options.map((o: any) => o.value)).toEqual(["nonoverlap", "overlap"]);
  });

  it("Generate sends what the built-in page sends (no use_random_seed) to the same route, and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, folder_root: "r", metadata: { text: "a drum", seed: "5" } };
    const h = run(answer);
    await h.generate({ ...h.box.state, text: "a drum", seed: 5 });
    expect(h.box.calls[0].url).toBe("/api/gradio/magnet");
    const { use_random_seed, ...expected } = { ...initialMagnetParams, text: "a drum", seed: 5 };
    expect(h.box.calls[0].body).toEqual(expected);
    expect(h.box.history).toEqual([answer]);
  });

  it("Reset restores the defaults", async () => {
    const h = run(null);
    h.box.state = { ...h.box.state, top_k: 50, span_arrangement: "overlap" };
    const reset = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "host:state.reset");
    await h.runAction(reset.props.onClick);
    expect(h.box.state).toEqual(initialMagnetParams);
  });

  it("History cards are labelled by the text", () => {
    expect(find(built.page.root, (n) => n.type === "History").props.labelKey).toBe("text");
  });
});
