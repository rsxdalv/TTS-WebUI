// @vitest-environment node
// The Kokoro extension page (examples/ext-page-kokoro-react): the built-in Kokoro page in the page format. It must pass as an
// untrusted page for its record and send what the built-in page sends to the same host route.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { initialKokoroParams } from "../tabs/KokoroParams";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-kokoro-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/kokoro-tts/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

describe("the Kokoro extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
    expect(built.page.calls.host).toEqual(["state.reset"]);
  });

  it("starts from the built-in page's defaults, under the same names", () => {
    expect(built.page.state).toEqual(initialKokoroParams);
  });

  it("offers the built-in page's 53 voices, and the custom box writes the same field", () => {
    const select = find(built.page.root, (n) => n.type === "Select" && n.props?.bind === "voice");
    expect(select.props.options).toHaveLength(53);
    expect(select.props.options[0]).toEqual({ value: "af_heart", label: "🇺🇸 🚺 Heart ❤️" });
    expect(find(built.page.root, (n) => n.type === "TextInput" && n.props?.bind === "voice")).toBeTruthy();
    const speed = find(built.page.root, (n) => n.type === "Slider" && n.props?.bind === "speed");
    expect([speed.props.min, speed.props.max, speed.props.step, speed.props.decimals]).toEqual([0.25, 4, 0.05, 2]);
  });

  it("Generate sends what the built-in page sends (no use_random_seed) to the same route, and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, tokens: "t", metadata: { text: "hi", voice: "af_heart", speed: 1, model_name: "hexgrad/Kokoro-82M", use_gpu: true, seed: 5 }, folder_root: "r" };
    const h = run(answer);
    await h.generate({ ...h.box.state, seed: 5 });
    expect(h.box.calls[0].url).toBe("/api/gradio/kokoro_generate");
    const { use_random_seed, ...expected } = { ...initialKokoroParams, seed: 5 };
    expect(h.box.calls[0].body).toEqual(expected);
    expect(h.box.history).toEqual([answer]);
  });

  it("Reset restores the defaults", async () => {
    const h = run(null);
    h.box.state = { ...h.box.state, speed: 2, voice: "am_adam" };
    const reset = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "host:state.reset");
    await h.runAction(reset.props.onClick);
    expect(h.box.state).toEqual(initialKokoroParams);
  });

  it("History cards are labelled by the text", () => {
    expect(find(built.page.root, (n) => n.type === "History").props.labelKey).toBe("text");
  });
});
