// @vitest-environment node
import { describe, expect, it } from "vitest";
import demo from "../schema-ui/pages/demo.json";
import logicDemo from "../schema-ui/pages/logic-demo.json";
import { entryFromInstalled, judgePreview, type InstalledPage, type PreviewAnswer } from "./manage";

const privileges = { url: "/api/go-data/privileges", method: "GET" as const };
const good = (over: Partial<PreviewAnswer> = {}): PreviewAnswer => ({
  ok: true,
  problems: [],
  record: { id: "logic-demo", name: "Logic demo", ext: { privileges }, permissions: { host: [], logic: ["ext.call"] } },
  page: logicDemo,
  has_logic: true,
  digest: "abc123",
  ...over,
});

describe("judgePreview", () => {
  it("offers the install for a folder the host and the app both accept, with the prompt", () => {
    const v = judgePreview(good());
    expect(v.canInstall).toBe(true);
    expect(v.digest).toBe("abc123");
    expect(v.title).toBe("Sandboxed logic demo");
    const text = v.lines.join("\n");
    expect(text).toMatch(/Calls GET \/api\/go-data\/privileges \(as ext:privileges\)/);
    expect(text).toMatch(/functions: readPrivileges, spin, suggest/); // from the page itself
    expect(text).toMatch(/may call the endpoints listed above itself/);
  });

  it("does not offer it when the host found problems, and keeps the digest out of reach", () => {
    const v = judgePreview(good({ ok: false, problems: ["page.json is missing"], digest: undefined }));
    expect(v.canInstall).toBe(false);
    expect(v.reasons).toContain("page.json is missing");
  });

  it("does not offer a page the app would refuse at load: it asks for more than the record lists", () => {
    // the demo page uses host:state.patch and host:state.reset; the record lists neither
    const v = judgePreview(good({ record: { id: "demo", ext: { privileges }, permissions: { host: [], logic: [] } }, page: demo, has_logic: false }));
    expect(v.canInstall).toBe(false);
    expect(v.reasons.join("\n")).toMatch(/host:state.patch, which was not approved/);
    // and the same page with the record that lists them
    expect(judgePreview(good({ record: { id: "demo", ext: { privileges }, permissions: { host: ["state.patch", "state.reset"], logic: [] } }, page: demo, has_logic: false })).canInstall).toBe(true);
  });

  it("does not offer a page that calls logic: without a logic file", () => {
    const v = judgePreview(good({ has_logic: false }));
    expect(v.canInstall).toBe(false);
    expect(v.reasons.join("\n")).toMatch(/no logic file/);
  });

  it("does not offer a page the compiler's check refuses, or one that is not for its record", () => {
    const bad = JSON.parse(JSON.stringify(logicDemo));
    bad.root.children[0].children[0].props = { ...bad.root.children[0].children[0].props, className: "fixed inset-0 z-50" };
    expect(judgePreview(good({ page: bad })).canInstall).toBe(false);
    expect(judgePreview(good({ record: { id: "other", ext: { privileges }, permissions: { host: [], logic: [] } } })).reasons.join("\n")).toMatch(/record is for "other"/);
  });

  it("never offers an install without the digest", () => {
    expect(judgePreview(good({ digest: undefined })).canInstall).toBe(false);
  });

  it("has only the host's problems to show when the record could not be read", () => {
    const v = judgePreview({ ok: false, problems: ["extension.json is missing"], has_logic: false });
    expect(v).toEqual({ canInstall: false, reasons: ["extension.json is missing"], lines: [], notes: [] });
  });
});

describe("entryFromInstalled", () => {
  it("builds the record the prompt is worded from", () => {
    const p: InstalledPage = { id: "x", name: "X", dir: "extensions-pages/x", ext: {}, permissions: { host: ["history.add"], logic: [] }, has_logic: true };
    const e = entryFromInstalled(p);
    expect(e.logic).toBe("logic.js");
    expect(e.permissions.host).toEqual(["history.add"]);
    expect(entryFromInstalled({ ...p, has_logic: false }).logic).toBeUndefined();
  });
});
