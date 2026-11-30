// @vitest-environment node
import { describe, expect, it } from "vitest";
import logicDemo from "../schema-ui/pages/logic-demo.json";
import demo from "../schema-ui/pages/demo.json";
import { listProblem, loadExtPage, loadExtPages } from "./load";
import { describeApproval, prepareExtPage, type ExtPageEntry } from "./prepare";

const privileges = { url: "/api/go-data/privileges", method: "GET" as const };
const logicEntry = (over: Partial<ExtPageEntry> = {}): ExtPageEntry => ({
  id: "logic-demo",
  name: "Logic demo",
  page: "/ext-page/files/logic-demo/page.json",
  logic: "/ext-page/files/logic-demo/logic.js",
  ext: { privileges },
  permissions: { host: [], logic: ["ext.call"] },
  ...over,
});
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const reasonsOf = (r: ReturnType<typeof prepareExtPage>) => (r.ok ? [] : r.reasons.join(" | "));

describe("prepareExtPage", () => {
  it("accepts a page that stays inside its record", () => {
    const r = prepareExtPage(logicEntry(), logicDemo, "tts.define({fns:{}})");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.options.trust).toBe("untrusted");
    expect(r.options.persist).toBe("ext-page.logic-demo");
    expect(r.options.createLogic).toBeTypeOf("function");
    // the endpoint comes from the record, never from the page
    expect(r.options.resolveExt("privileges")).toEqual({ url: "/api/go-data/privileges", method: "GET", omit: undefined });
    expect(r.options.resolveExt("other")).toBeUndefined();
    expect(r.options.resolveExt("constructor")).toBeUndefined();
  });

  it("has no logic host for a page without logic", () => {
    const page = clone(logicDemo) as any;
    page.calls.logic = [];
    const r = prepareExtPage(logicEntry({ logic: undefined }), page, undefined);
    expect(r.ok && r.options.createLogic).toBeFalsy();
  });

  it("refuses a page that is not for its record", () => {
    expect(reasonsOf(prepareExtPage(logicEntry({ id: "someone-else" }), logicDemo, "x"))).toMatch(/says it is "logic-demo", the record is for "someone-else"/);
  });

  it("keeps a page's history inside its own name, so it cannot read another page's items", () => {
    const own = (history: string) => {
      const p = clone(logicDemo) as any;
      p.history = history;
      return prepareExtPage(logicEntry(), p, "x");
    };
    expect(own("chatterbox").ok).toBe(false);
    expect(reasonsOf(own("chatterbox"))).toMatch(/not its own/);
    expect(own("chatterboxParams.v3").ok).toBe(false);
    expect(own("logic-demo-evil").ok).toBe(false); // a prefix is not a namespace
    expect(own("logic-demo").ok).toBe(true);
    expect(own("logic-demo.runs").ok).toBe(true);
  });

  it("refuses a host capability that was not approved", () => {
    // the demo page uses host:state.patch and host:state.reset
    const entry = logicEntry({ id: "demo", ext: { privileges }, permissions: { host: ["state.patch"], logic: [] } });
    const r = prepareExtPage(entry, demo, undefined);
    expect(r.ok).toBe(false);
    expect(reasonsOf(r)).toMatch(/host:state.reset, which was not approved/);
    expect(reasonsOf(r)).not.toMatch(/host:state.patch/);
    expect(prepareExtPage({ ...entry, permissions: { host: ["state.patch", "state.reset"], logic: [] } }, demo, undefined).ok).toBe(true);
  });

  it("refuses an ext: function the record has no endpoint for", () => {
    expect(reasonsOf(prepareExtPage(logicEntry({ ext: {} }), logicDemo, "x"))).toMatch(/ext:privileges, and the record has no endpoint/);
  });

  it("refuses logic: calls when the record has no logic file", () => {
    expect(reasonsOf(prepareExtPage(logicEntry({ logic: undefined }), logicDemo, undefined))).toMatch(/no logic file/);
  });

  it("refuses a page the compiler's check refuses", () => {
    const page = clone(logicDemo) as any;
    page.root.children[0].children[0].props = { ...page.root.children[0].children[0].props, className: "fixed inset-0 z-50 bg-[url(https://evil.test/x.png)]" };
    const r = prepareExtPage(logicEntry(), page, "x");
    expect(r.ok).toBe(false);
    expect(r.ok ? [] : r.diagnostics.some((d) => d.level === "error")).toBe(true);
    expect(prepareExtPage(logicEntry(), { schema: 2 }, "x").ok).toBe(false);
    expect(prepareExtPage(logicEntry(), "nope", "x").ok).toBe(false);
  });

  it("notes an approved capability this host does not have, and grants nothing for it", () => {
    const r = prepareExtPage(logicEntry({ permissions: { host: [], logic: ["ext.call", "audiocpp.generate"] } }), logicDemo, "x");
    expect(r.ok && r.notes.join()).toMatch(/audiocpp.generate/);
  });
});

describe("describeApproval", () => {
  it("says what the page can reach, endpoint by endpoint", () => {
    const text = describeApproval(logicEntry({ permissions: { host: ["history.add"], logic: ["ext.call"] } })).join("\n");
    // no page given: it is not known who calls the endpoint
    expect(text).toMatch(/May call GET \/api\/go-data\/privileges \(as ext:privileges\), from its code/);
    const withPage = describeApproval(logicEntry(), { calls: { ext: ["privileges"], host: [], logic: [] } } as any).join("\n");
    expect(withPage).toMatch(/Calls GET \/api\/go-data\/privileges \(as ext:privileges\) with the values of the page's settings/);
    expect(text).toMatch(/host:history.add/);
    expect(text).toMatch(/sandbox with no network/);
    expect(text).toMatch(/may call the endpoints listed above itself/);
    expect(describeApproval(logicEntry({ logic: undefined, ext: {} })).join("\n")).not.toMatch(/sandbox/);
    expect(describeApproval(logicEntry({ permissions: { host: [], logic: [] } })).join("\n")).toMatch(/ask this app for nothing/);
  });
});

describe("loading", () => {
  const ok = (body: string) => new Response(body, { status: 200 });
  const files = (map: Record<string, string>) => async (url: string) => (url in map ? ok(map[url]) : new Response("no", { status: 404, statusText: "Not Found" }));

  it("reads the page and its logic and checks them", async () => {
    const rec = await loadExtPage(logicEntry(), files({ "/ext-page/files/logic-demo/page.json": JSON.stringify(logicDemo), "/ext-page/files/logic-demo/logic.js": "tts.define({fns:{}})" }));
    expect(rec.status).toBe("ok");
    expect(rec.page?.id).toBe("logic-demo");
  });

  it("says rejected for a page that is not JSON, and failed for a missing file", async () => {
    expect((await loadExtPage(logicEntry({ logic: undefined }), files({ "/ext-page/files/logic-demo/page.json": "<html>" }))).status).toBe("rejected");
    const missing = await loadExtPage(logicEntry(), files({}));
    expect(missing.status).toBe("failed");
    expect(missing.reasons[0]).toMatch(/404/);
  });

  it("fetches only from the host's own file route", async () => {
    let asked = 0;
    const rec = await loadExtPage(logicEntry({ page: "https://evil.test/page.json", logic: undefined }), async () => (asked++, ok("{}")));
    expect(rec.status).toBe("failed");
    expect(asked).toBe(0);
    expect((await loadExtPage(logicEntry({ page: "//evil.test/ext-page/files/x", logic: undefined }), async () => (asked++, ok("{}")))).status).toBe("failed");
    expect(asked).toBe(0);
  });

  it("refuses a file over the size limit", async () => {
    const big = "x".repeat(256 * 1024 + 1);
    const rec = await loadExtPage(logicEntry(), files({ "/ext-page/files/logic-demo/page.json": JSON.stringify(logicDemo), "/ext-page/files/logic-demo/logic.js": big }));
    expect(rec.status).toBe("failed");
    expect(rec.reasons[0]).toMatch(/over/);
  });

  it("says why the list is empty: the control port, an unreadable answer, or none installed", async () => {
    const blocked = await loadExtPages(async () => new Response(JSON.stringify({ blocked: true }), { status: 403 }));
    expect(blocked).toEqual({ state: "blocked", pages: [] });
    expect(listProblem(blocked)).toMatch(/control port.*does not run them/);

    const missing = await loadExtPages(async () => new Response("", { status: 404, statusText: "Not Found" }));
    expect(missing.state).toBe("unreadable");
    expect(listProblem(missing)).toContain("could not be read (404 Not Found)");

    expect((await loadExtPages(async () => ok("<html>"))).state).toBe("unreadable");
    expect((await loadExtPages(async () => ok(JSON.stringify({ pages: "x" })))).state).toBe("unreadable");
    expect((await loadExtPages(async () => { throw new Error("network down"); })).detail).toBe("network down");

    const none = await loadExtPages(async () => ok(JSON.stringify({ pages: [] })));
    expect(none).toEqual({ state: "ok", pages: [] });
    expect(listProblem(none)).toBe("");
  });

  it("gives one record per entry", async () => {
    const f = files({
      "/ext-page/manifest.json": JSON.stringify({ pages: [logicEntry(), logicEntry({ id: "broken", page: "/ext-page/files/broken/page.json", logic: undefined })] }),
      "/ext-page/files/logic-demo/page.json": JSON.stringify(logicDemo),
      "/ext-page/files/logic-demo/logic.js": "tts.define({fns:{}})",
    });
    const recs = await loadExtPages(f);
    expect(recs.state).toBe("ok");
    expect(recs.pages.map((r) => [r.entry.id, r.status])).toEqual([["logic-demo", "ok"], ["broken", "failed"]]);
  });
});
