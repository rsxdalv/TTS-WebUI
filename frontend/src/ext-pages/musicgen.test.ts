// @vitest-environment node
// The Musicgen extension page (examples/ext-page-musicgen-react): the built-in Musicgen page in the page format. It must pass as an
// untrusted page for its record and send what the built-in page sends to the same host route.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { initialMusicgenParams } from "../tabs/MusicgenParams";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-musicgen-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/musicgen-tts/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

describe("the Musicgen extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
    expect(built.page.calls.host).toEqual(["state.reset"]);
  });

  it("starts from the built-in page's defaults, under the same names (an empty melody is no melody)", () => {
    expect(built.page.state).toEqual({ ...initialMusicgenParams, melody: "" });
  });

  it("offers every model the built-in page's Size, Stereo and Melody switches can make", () => {
    const select = find(built.page.root, (n) => n.type === "Select" && n.props?.bind === "model_name");
    const names = select.props.options.map((o: any) => o.value);
    const sizes = ["small", "medium", "large"];
    const made = new Set<string>(["facebook/audiogen-medium"]);
    for (const size of sizes) for (const stereo of [false, true]) for (const melody of [false, true]) {
      if (melody && size === "small") continue; // the built-in page has no small melody model
      made.add(`facebook/musicgen${stereo ? "-stereo" : ""}-${melody ? "melody" + (size === "large" ? "-large" : "") : size}`);
    }
    expect([...names].sort()).toEqual([...made].sort());
  });

  it("has the built-in page's ranges and a melody input", () => {
    const range = (bind: string) => { const n = find(built.page.root, (x) => x.type === "Slider" && x.props?.bind === bind); return [n.props.min, n.props.max, n.props.step]; };
    expect(range("duration")).toEqual([0.5, 360, 0.5]);
    expect(range("topk")).toEqual([0, 250, 1]);
    expect(range("topp")).toEqual([0, 1.5, 0.01]);
    expect(range("temperature")).toEqual([0, 1.5, 0.01]);
    expect(range("cfg_coef")).toEqual([0, 10, 0.1]);
    expect(find(built.page.root, (n) => n.type === "FileInput" && n.props?.bind === "melody")).toBeTruthy();
  });

  it("Generate sends what the built-in page sends (no use_random_seed) to the same route, and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, folder_root: "r", metadata: { text: "hi", model: "facebook/musicgen-small", model_name: "facebook/musicgen-small", seed: "5" } };
    const h = run(answer);
    await h.generate({ ...h.box.state, seed: 5 });
    expect(h.box.calls[0].url).toBe("/api/gradio/musicgen");
    const { use_random_seed, ...expected } = { ...initialMusicgenParams, melody: "", seed: 5 };
    expect(h.box.calls[0].body).toEqual(expected);
    expect(h.box.history).toEqual([answer]);
  });

  it("leaves out the metadata keys that \"use parameters\" copies into the state, which the engine would refuse", async () => {
    const h = run({});
    const extra = { model: "m", prompt: "p", hash: "h", date: "d", models: {}, _version: "1", _hash_version: "1", _type: "musicgen", _audiocraft_version: "1" };
    await h.generate({ ...h.box.state, ...extra });
    for (const k of Object.keys(extra)) expect(Object.keys(h.box.calls[0].body)).not.toContain(k);
  });

  it("Reset restores the defaults", async () => {
    const h = run(null);
    h.box.state = { ...h.box.state, duration: 30, model_name: "facebook/musicgen-large" };
    const reset = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "host:state.reset");
    await h.runAction(reset.props.onClick);
    expect(h.box.state).toEqual({ ...initialMusicgenParams, melody: "" });
  });

  it("History cards are labelled by the text", () => {
    expect(find(built.page.root, (n) => n.type === "History").props.labelKey).toBe("text");
  });
});
