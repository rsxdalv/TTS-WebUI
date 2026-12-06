// @vitest-environment node
// The ACE-Step extension page (examples/ext-page-ace-step-react): the built-in ACE-Step page in the page format. It must pass as an
// untrusted page for its record and send what the built-in page sends to the same host route.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { initialAceStepParams } from "../tabs/AceStepParams";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-ace-step-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/ace-step/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

describe("the ACE-Step extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
    expect(built.page.calls.host).toEqual(["state.reset"]);
  });

  it("starts from the built-in page's defaults, under the same names", () => {
    expect(built.page.state).toEqual({ ...initialAceStepParams, ref_audio_input: null });
  });

  it("has the built-in page's ranges, choices and the reference-audio input", () => {
    const slider = (bind: string) => find(built.page.root, (n) => n.type === "Slider" && n.props?.bind === bind).props;
    expect([slider("audio_duration").min, slider("audio_duration").max]).toEqual([-1, 240]);
    expect([slider("infer_steps").min, slider("infer_steps").max]).toEqual([1, 1000]);
    expect([slider("granularity_scale").min, slider("granularity_scale").max]).toEqual([-100, 100]);
    expect(find(built.page.root, (n) => n.type === "Radio" && n.props?.bind === "cfg_type").props.options.map((o: any) => o.value)).toEqual(["cfg", "apg", "cfg_star"]);
    expect(find(built.page.root, (n) => n.type === "Radio" && n.props?.bind === "scheduler_type").props.options.map((o: any) => o.value)).toEqual(["euler", "heun"]);
    expect(find(built.page.root, (n) => n.type === "FileInput" && n.props?.bind === "ref_audio_input")).toBeTruthy();
  });

  it("Generate sends the built-in page's fields (the seed too, which the route turns into manual seeds) to the same route, and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, metadata: { tags: "t", seed: "5" } };
    const h = run(answer);
    await h.generate({ ...h.box.state, seed: 5 });
    expect(h.box.calls[0].url).toBe("/api/gradio/ace_step_infer");
    const { use_random_seed, ...expected } = { ...initialAceStepParams, ref_audio_input: null, seed: 5 };
    expect(h.box.calls[0].body).toEqual(expected);
    expect(h.box.history).toEqual([answer]);
  });

  it("Reset restores the defaults", async () => {
    const h = run(null);
    h.box.state = { ...h.box.state, infer_steps: 50, cfg_type: "cfg" };
    const reset = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "host:state.reset");
    await h.runAction(reset.props.onClick);
    expect(h.box.state).toEqual({ ...initialAceStepParams, ref_audio_input: null });
  });

  it("History cards are labelled by the tags", () => {
    expect(find(built.page.root, (n) => n.type === "History").props.labelKey).toBe("tags");
  });
});
