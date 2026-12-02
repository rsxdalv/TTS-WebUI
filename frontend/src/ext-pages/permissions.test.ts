import { describe, expect, it } from "vitest";
import { permissionItems } from "./permissions";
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
