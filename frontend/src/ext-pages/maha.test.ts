// @vitest-environment node
// The Maha extension page (examples/ext-page-maha-react): the built-in Maha page in the page format. It must pass as an
// untrusted page for its record and send what the built-in page sends to the same host route.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { initialMahaParams } from "../tabs/MahaParams";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-maha-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/maha-tts/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

describe("the Maha extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
    expect(built.page.calls.host).toEqual(["state.patch", "state.reset"]);
  });

  it("starts from the built-in page's defaults, under the same names", () => {
    const { refresh, ...state } = built.page.state as Record<string, unknown>;
    expect(state).toEqual(initialMahaParams);
    expect(refresh).toBe(0);
  });

  it("has the built-in page's choices", () => {
    const radio = (bind: string) => find(built.page.root, (n) => n.type === "Radio" && n.props?.bind === bind).props.options;
    expect(radio("model_name").map((o: any) => o.value)).toEqual(["Smolie-en", "Smolie-in"]);
    expect(radio("text_language")).toHaveLength(9);
    expect(radio("device").map((o: any) => o.value)).toEqual(["auto", "cpu", "cuda"]);
  });

  it("Generate sends what the built-in page sends (no use_random_seed, no refresh) to the same route, and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, metadata: { ...initialMahaParams, text: "hi", seed: 3 } };
    const h = run(answer);
    await h.generate({ ...h.box.state, text: "hi", seed: 3 });
    expect(h.box.calls[0].url).toBe("/api/gradio/maha");
    const { use_random_seed, ...expected } = { ...initialMahaParams, text: "hi", seed: 3 };
    expect(h.box.calls[0].body).toEqual(expected);
    expect(h.box.history).toEqual([answer]);
  });

  it("loads the speakers with no body, and Refresh reloads them through `refresh`", async () => {
    const h = run(["a", "b"]);
    await h.loadData("speakers");
    expect(h.box.data).toEqual({ speakers: ["a", "b"] });
    expect(h.box.calls).toEqual([{ url: "/api/gradio/maha_tts_refresh_voices", body: {} }]);
    const refresh = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.args?.refresh);
    await h.runAction(refresh.props.onClick);
    expect(h.box.state.refresh).toBe(1);
  });

  it("Unload sends an empty body, the folder button opens the engine's voices folder, and Reset restores the defaults", async () => {
    const h = run(null);
    await h.runAction(find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "ext:unload_model").props.onClick);
    await h.runAction(find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "ext:open_folder").props.onClick);
    expect(h.box.calls).toEqual([
      { url: "/api/gradio/maha_tts_unload_model", body: {} },
      { url: "/api/gradio/open_folder", body: { path: "voices/maha-tts" } },
    ]);
    h.box.state = { ...h.box.state, device: "cpu", text: "x" };
    await h.runAction(find(h.page.root, (n) => n.type === "Button" && n.props?.onClick === "host:state.reset" || n.props?.onClick?.call === "host:state.reset").props.onClick);
    expect(h.box.state).toEqual({ ...initialMahaParams, refresh: 0 });
  });
});
