// @vitest-environment node
// The VALL-E X extension page (examples/ext-page-vallex-react): the built-in page in the page format. It must pass as an
// untrusted page for its record, send what the built-in page sends, and show the two previews' answers.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { initialVallexParams } from "../tabs/VallexParams";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

const dir = path.join(__dirname, "..", "..", "examples", "ext-page-vallex-react");
const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
const entry: ExtPageEntry = { id: record.id, name: record.name, page: "/ext-page/files/vall-e-x/page.json", pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };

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

function run(answer: (url: string) => unknown) {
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

describe("the VALL-E X extension page", () => {
  it("builds as an untrusted page and passes the app's checks for its record", () => {
    expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
    expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
    expect(built.page.calls.logic).toEqual([]);
  });

  it("starts from the built-in page's defaults, under the same names", () => {
    const { tokens, split_text, ...params } = built.page.state as Record<string, unknown>;
    expect(params).toEqual(initialVallexParams);
    expect([tokens, split_text]).toEqual(["", ""]);
  });

  it("offers the built-in page's languages, accents and modes", () => {
    const opts = (bind: string) => find(built.page.root, (n) => n.type === "Radio" && n.props?.bind === bind).props.options.map((o: any) => o.value);
    expect(opts("language")).toEqual(["Mix", "English", "中文", "日本語"]);
    expect(opts("accent")).toEqual(["no-accent", "English", "中文", "日本語"]);
    expect(opts("mode")).toEqual(["short", "fixed-prompt", "sliding-window"]);
  });

  it("Generate sends what the built-in page sends (no use_random_seed, none of the preview fields) and files the answer", async () => {
    const answer = { audio: { data: "/a.wav" }, metadata: { text: "hi", prompt: "", language: "Mix", accent: "no-accent", mode: "short" } };
    const h = run(() => answer);
    h.box.state = { ...h.box.state, text: "hi", tokens: "x", split_text: "y" };
    await h.generate({ ...h.box.state, seed: 3 });
    expect(h.box.calls[0].url).toBe("/api/gradio/vall_e_x_generate");
    expect(h.box.calls[0].body).toEqual({ seed: 3, text: "hi", prompt: "", language: "Mix", accent: "no-accent", mode: "short" });
    expect(h.box.history).toEqual([answer]);
  });

  it("the Preview buttons send what the built-in page sends and show the answer", async () => {
    const h = run((url) => (url.endsWith("tokenize") ? { tokens: "a b c" } : { split_text: "One.\nTwo." }));
    h.box.state = { ...h.box.state, text: "One. Two.", language: "English" };
    const tokens = find(h.page.root, (n) => n.type === "Button" && JSON.stringify(n.props?.onClick).includes("ext:tokenize"));
    await h.runAction(tokens.props.onClick);
    const split = find(h.page.root, (n) => n.type === "Button" && JSON.stringify(n.props?.onClick).includes("ext:split_text"));
    await h.runAction(split.props.onClick);
    expect(h.box.error).toBe("");
    expect(h.box.calls).toEqual([
      { url: "/api/gradio/vall_e_x_tokenize", body: { text: "One. Two.", language: "English" } },
      { url: "/api/gradio/vall_e_x_split_text_into_sentences", body: { text: "One. Two." } },
    ]);
    expect([h.box.state.tokens, h.box.state.split_text]).toEqual(["a b c", "One.\nTwo."]);
  });

  it("Reset restores the defaults", async () => {
    const h = run(() => null);
    h.box.state = { ...h.box.state, mode: "sliding-window", text: "x" };
    const reset = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.call === "host:state.reset");
    await h.runAction(reset.props.onClick);
    expect(h.box.state).toEqual(built.page.state);
  });
});
