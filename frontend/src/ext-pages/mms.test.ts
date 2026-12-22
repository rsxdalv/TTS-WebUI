// @vitest-environment node
// The MMS extension page (examples/ext-page-mms-react): the built-in MMS page in the page format. It must pass as an
// untrusted page for its record and send what the built-in page sends to the same host route.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { MMS_LANGUAGE_DATA } from "../components/MMS_LANGUAGE_DATA";
import { initialMMSParams } from "../tabs/MMSParams";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-mms-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/mms-tts/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

describe("the MMS extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
    expect(built.page.calls.host).toEqual(["state.reset"]);
    expect(built.page.history).toBe("mms-tts");
  });

  it("starts from the built-in page's defaults, under the same names", () => {
    expect(built.page.state).toEqual(initialMMSParams);
  });

  it("offers the built-in page's languages and slider ranges", () => {
    const select = find(built.page.root, (n) => n.type === "Select" && n.props?.bind === "language");
    // the page cannot import the app's list, so it holds a copy: this is what keeps the two the same
    expect(select.props.options).toEqual(MMS_LANGUAGE_DATA.map(([label, value]) => ({ value, label })));
    const range = (bind: string) => { const n = find(built.page.root, (x) => x.type === "Slider" && x.props?.bind === bind); return [n.props.min, n.props.max, n.props.step, n.props.decimals]; };
    expect(range("speaking_rate")).toEqual([0.1, 10, 0.1, 1]);
    expect(range("noise_scale")).toEqual([-2.5, 2.5, 0.05, 2]);
    expect(range("noise_scale_duration")).toEqual([-1, 2, 0.05, 2]);
  });

  it("Generate sends what the built-in page sends (no use_random_seed) to the same route, and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, metadata: { ...initialMMSParams, text: "hi", seed: 5 } };
    const h = run(answer);
    await h.generate({ ...h.box.state, text: "hi", seed: 5 });
    expect(h.box.calls[0].url).toBe("/api/gradio/mms");
    const { use_random_seed, ...expected } = { ...initialMMSParams, text: "hi", seed: 5 };
    expect(h.box.calls[0].body).toEqual(expected);
    expect(h.box.history).toEqual([answer]);
  });

  it("Unload sends an empty body to the unload route, and Reset restores the defaults", async () => {
    const h = run(null);
    const unload = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick === "ext:unload_model" || n.props?.onClick?.call === "ext:unload_model");
    await h.runAction(unload.props.onClick);
    expect(h.box.calls).toEqual([{ url: "/api/gradio/mms_unload_model", body: {} }]);
    h.box.state = { ...h.box.state, speaking_rate: 5, language: "deu" };
    const reset = find(h.page.root, (n) => n.type === "Button" && JSON.stringify(n.props?.onClick).includes("host:state.reset"));
    await h.runAction(reset.props.onClick);
    expect(h.box.state).toEqual(initialMMSParams);
  });
});
