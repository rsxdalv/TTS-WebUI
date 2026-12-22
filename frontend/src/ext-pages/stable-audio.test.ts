// @vitest-environment node
// The Stable Audio extension page (examples/ext-page-stable-audio-react): the built-in Stable Audio page in the page format. It must
// pass as an untrusted page for its record and send what the built-in page sends to the same host route. Its model controls
// (status, load, unload, download) keep page-only state that Generate leaves out.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

// the former built-in page's defaults: what the host route was sent
const initialStableAudioParams = {
  seed: 0,
  use_random_seed: true,

  text: "lofi hip hop beats to relax/study to",
  negative_prompt: "",
  seconds_start: 0,
  seconds_total: 60,
  cfg_scale: 7,
  steps: 100,
  preview_every: 0,
  sampler_type: "dpmpp-3m-sde",
  sigma_min: 0.03,
  sigma_max: 500,
  cfg_rescale: 0,
  use_init: false,
  init_audio: undefined,
  init_noise_level: 0.1,
};

// the model controls' own state: never sent to the generate route (token is a Hugging Face token)
const pageOnlyState = { model: "", half: false, repo: "stabilityai/stable-audio-open-small", token: "", refresh: 0 };

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-stable-audio-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/stable-audio/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

describe("the Stable Audio extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
    expect(built.page.calls.host).toEqual(["state.patch"]);
  });

  it("starts from the built-in page's defaults, under the same names (an unset init audio is empty), plus the model controls' state", () => {
    expect(built.page.state).toEqual({ ...initialStableAudioParams, init_audio: "", ...pageOnlyState });
  });

  it("has the built-in page's ranges", () => {
    const range = (bind: string) => { const n = find(built.page.root, (x) => x.type === "Slider" && x.props?.bind === bind); return [n.props.min, n.props.max, n.props.step]; };
    expect(range("seconds_start")).toEqual([0, 512, 1]);
    expect(range("seconds_total")).toEqual([0, 512, 1]);
    expect(range("cfg_scale")).toEqual([0, 50, 0.01]);
    expect(range("steps")).toEqual([0, 500, 1]);
  });

  it("Generate sends what the built-in page sends (no use_random_seed, no model controls' state) to the same route, and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, gallery: [] };
    const h = run(answer);
    await h.generate({ ...h.box.state, text: "rain", seed: 5 });
    expect(h.box.calls[0].url).toBe("/api/gradio/stable_audio_generate");
    const { use_random_seed: _r, ...expected } = { ...initialStableAudioParams, init_audio: "", text: "rain", seed: 5 };
    expect(h.box.calls[0].body).toEqual(expected);
    expect(h.box.history).toEqual([answer]);
  });
});
