// @vitest-environment node
// The baseline check for porting a built-in React page to an extension page (a page-format example under
// examples/ext-page-<name>-react). A port's test file calls portBaseline() for the checks every port needs, then adds the
// tests for what is particular to that engine. It shares what each test file used to copy: the build, the app's own checks
// for the record, a fake host to run actions against, and the finder.
//
//   const base = await portBaseline({ example: "ext-page-foo-react", defaults: initialFooParams, route: "/api/gradio/foo", omit: ["use_random_seed"], answer: {...} });
//   // base.built, base.prepared, base.run(answer), base.find(node, pred) for the engine's own tests
//
// What it checks, and why each one has bitten a port:
//   - the page builds as untrusted and passes prepareExtPage for its record (what the app does at load)
//   - the state is exactly the built-in page's defaults, same names: "use parameters" copies a history item's metadata into the state
//   - `generate` maps to the host route, and the body is the state minus `omit` (the engine refuses a key it does not know)
//   - the answer lands in the history as it is (the same item the built-in page stores)
//   - the page keeps its history under its own id, and its `host`/`logic` permissions match what the tree uses
//   - the route is on the Go host's allowlist (extPageHostEndpoints in extui/ext_pages.go) as POST: without it the page loads and Generate is refused
//   - Reset (if the page has one) puts the state back to the defaults
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildPage } from "../../packages/ui-json/bin/ui-json.mjs";
import { makeActions, type ActionDeps } from "../schema-ui/runtime";
import type { Page } from "../schema-ui/contract";
import { prepareExtPage, type ExtPageEntry } from "./prepare";

export const find = (node: any, pred: (n: any) => boolean): any => {
  if (!node || typeof node !== "object") return undefined;
  if (pred(node)) return node;
  for (const c of node.children ?? []) {
    const f = find(c, pred);
    if (f) return f;
  }
  return undefined;
};

export type PortOptions = {
  /** The folder under frontend/examples, e.g. "ext-page-kokoro-react". */
  example: string;
  /** The built-in page's initial parameters (its `initial...Params`): the page's state must equal them. */
  defaults: Record<string, unknown>;
  /** The host route `generate` maps to, e.g. "/api/gradio/kokoro_generate". */
  route: string;
  /** Keys the built-in page leaves out of the request (use_random_seed, ...): the record's `omit` must list them. */
  omit?: string[];
  /** A realistic answer from the route, for the history check. */
  answer: unknown;
  /** State keys that are not in the built-in defaults on purpose (page-only helpers). */
  extraState?: string[];
};

export async function portBaseline(o: PortOptions) {
  const dir = path.join(__dirname, "..", "..", "examples", o.example);
  const record = JSON.parse(fs.readFileSync(path.join(dir, "extension.json"), "utf8"));
  const entry: ExtPageEntry = { id: record.id, name: record.name, page: `/ext-page/files/${record.id}/page.json`, pkg: record.pkg, nav: record.nav, ext: record.ext, permissions: record.permissions };
  const built = await buildPage(path.join(dir, "page.tsx"), { trust: "untrusted" });
  const prepared = prepareExtPage(entry, built.page, undefined);

  /** A fake host: state, history and calls in a box, the page's own actions run against it. */
  function run(answer: unknown = o.answer) {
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

  describe(`port baseline: ${o.example}`, () => {
    it("builds as an untrusted page and passes the app's checks for its record", () => {
      expect(built.ok, JSON.stringify(built.diagnostics)).toBe(true);
      expect(prepared.ok, prepared.ok ? "" : prepared.reasons.join("; ")).toBe(true);
      expect(record.id).toBe(built.page.id);
    });

    it("keeps its history under its own id and lists the calls its tree uses", () => {
      const h = built.page.history;
      expect(h === record.id || h?.startsWith(record.id + "."), `history "${h}" must be the page id or under it`).toBe(true);
      expect(built.page.calls.host, "the record's host permissions must match the page").toEqual(record.permissions.host);
      expect(built.page.calls.logic).toEqual(record.permissions.logic);
    });

    it("starts from the built-in page's defaults, under the same names", () => {
      const state = { ...(built.page.state as Record<string, unknown>) };
      for (const k of o.extraState ?? []) delete state[k];
      expect(state).toEqual(o.defaults);
    });

    it("maps generate to the host route, omitting the keys the built-in page omits", () => {
      expect(record.ext.generate?.url).toBe(o.route);
      expect(record.ext.generate?.method ?? "POST").toBe("POST");
      expect([...(record.ext.generate?.omit ?? [])].sort()).toEqual([...(o.omit ?? [])].sort());
    });

    it("Generate sends the built-in page's request body and files the answer unchanged", async () => {
      const h = run();
      await h.generate({ ...h.box.state });
      expect(h.box.error).toBe("");
      expect(h.box.calls[0].url).toBe(o.route);
      const expected = { ...(h.box.state as Record<string, unknown>) };
      for (const k of o.omit ?? []) delete expected[k];
      expect(h.box.calls[0].body).toEqual(expected);
      expect(h.box.history).toEqual(Array.isArray(o.answer) ? o.answer : [o.answer]);
    });

    it("the route is on the Go host's allowlist as a POST (extPageHostEndpoints)", () => {
      const go = fs.readFileSync(path.join(__dirname, "..", "..", "..", "core", "react_ui_backend", "extui", "ext_pages.go"), "utf8");
      expect(go, `add "POST ${o.route}" to extPageHostEndpoints and a row to ext_pages_test.go`).toContain(`"POST ${o.route}"`);
    });

    it("Reset, if the page has it, restores the defaults", async () => {
      const reset = find((built.page as Page).root, (n) => n.type === "Button" && n.props?.onClick?.call === "host:state.reset");
      if (!reset) return;
      const h = run(null);
      const key = Object.keys(o.defaults).find((k) => typeof o.defaults[k] === "number" && k !== "seed") ?? Object.keys(o.defaults)[0];
      h.box.state = { ...h.box.state, [key]: typeof o.defaults[key] === "number" ? (o.defaults[key] as number) + 1 : "changed" };
      await h.runAction(reset.props.onClick);
      expect(h.box.state).toEqual(built.page.state);
    });
  });

  return { built, prepared, record, run, find };
}
