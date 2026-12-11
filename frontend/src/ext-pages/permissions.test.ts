import { describe, expect, it } from "vitest";
import { permissionItems, permissionSummary } from "./permissions";
import type { ExtPageEntry } from "./types";

const entry = (over: Partial<ExtPageEntry> = {}): ExtPageEntry => ({
  id: "x",
  page: "p.json",
  ext: { generate: { url: "/api/gradio/bark" }, voices: { url: "/api/go-data/bark-voices", method: "GET" } },
  permissions: { host: ["state.patch"], logic: [] },
  ...over,
});

describe("permissionItems", () => {
  it("groups what the page may do, with the endpoints under their group", () => {
    const items = permissionItems(entry(), { calls: { ext: ["generate"], host: [], logic: [] } } as any);
    expect(items.map((i) => i.id)).toEqual(["page", "api", "host"]);
    const api = items[1];
    expect(api.title).toBe("Call 2 endpoints of this app");
    expect(api.rows[0]).toEqual({ label: "generate", value: "POST /api/gradio/bark", note: "" });
    expect(api.rows[1].value).toBe("GET /api/go-data/bark-voices");
    expect(items[2].rows[0]).toEqual({ label: "Change the page's own settings", value: "host:state.patch" });
  });
  it("has no endpoint, host or code group when there is none", () => {
    expect(permissionItems(entry({ ext: {}, permissions: { host: [], logic: [] } })).map((i) => i.id)).toEqual(["page"]);
  });
  it("adds the sandboxed code", () => {
    const items = permissionItems(entry({ logic: "l.js", permissions: { host: [], logic: ["ext.call"] } }));
    expect(items.at(-1)?.id).toBe("code");
  });
});

describe("what someone installing a page reads", () => {
  const full = entry({
    logic: "l.js",
    ext: { generate: { url: "/api/gradio/bark" }, voices: { url: "/api/go-data/bark-voices", method: "GET" } },
    permissions: { host: ["history.add", "brand.new"], logic: ["ext.call", "files.read"] },
  });
  const page = { calls: { ext: ["generate"], host: [], logic: ["prepare"] } } as any;
  const text = (items: ReturnType<typeof permissionItems>) =>
    items.map((i) => [i.title, i.detail, ...i.rows.map((r) => `${r.label} ${r.value} ${r.note ?? ""}`)].join(" ")).join(" ");

  it("names every endpoint, capability and function the old wording named", () => {
    for (const p of [page, undefined]) {
      const shown = text(permissionItems(full, p));
      for (const word of ["POST /api/gradio/bark", "GET /api/go-data/bark-voices", "generate", "voices", "host:history.add", "host:brand.new", "ext.call", "files.read", "sandbox", "no network"])
        expect(shown).toContain(word);
    }
    expect(text(permissionItems(full, page))).toContain("prepare");
  });
  it("does not claim a page's endpoints are code-only when the page file was not read", () => {
    const api = permissionItems(full).find((i) => i.id === "api")!;
    expect(api.rows.map((r) => r.note)).toEqual(["", ""]);
    expect(api.detail).toMatch(/The page may call these/);
  });
  it("says when the code may ask for nothing", () => {
    const code = permissionItems(entry({ logic: "l.js", permissions: { host: [], logic: [] } })).find((i) => i.id === "code")!;
    expect(code.detail).toContain("ask this app for nothing");
  });
  it("marks what can send things or runs code, and sums it up with those first", () => {
    const items = permissionItems(full, page);
    expect(items.filter((i) => i.power === "high").map((i) => i.id)).toEqual(["api", "code"]);
    expect(permissionSummary(items).map((s) => s.label)).toEqual(["calls 2 endpoints", "runs its own code", "uses app abilities"]);
    expect(permissionSummary(permissionItems(entry({ ext: {}, permissions: { host: [], logic: [] } }))).map((s) => s.label)).toEqual(["only shows a page"]);
  });
});
