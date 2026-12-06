import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HOST_API, HOST_BUILD, hostApiFor, pageForPath, resetRegistry, snapshot } from "../ext-host/registry";
import { loadAll, type LoaderDeps } from "../ext-host/loader";
import { ExtFramePage, type ManifestFrame } from "./ExtFramePage";
import { registerFrames } from "./extFrames";

const frame = (over: Partial<ManifestFrame> = {}): ManifestFrame => ({
  id: "ui",
  name: "My UI",
  url: "/ext-ui/frames/ui?v=1",
  permissions: ["toast", "engine"],
  engine: "tts_webui_extension.kokoro",
  nav: { label: "My UI", group: "Tools" },
  ...over,
});

beforeEach(() => resetRegistry());

describe("registerFrames", () => {
  it("makes a page at /ext/<id> with the sidebar entry of the manifest", () => {
    const [s] = registerFrames([frame()]);
    expect(s).toMatchObject({ id: "frame:ui", name: "My UI", state: "loaded", pages: ["/ext/ui"] });
    expect(s.message).toMatch(/sandboxed frame, asks for toast, engine/);
    const page = pageForPath(snapshot().pages, "/ext/ui");
    expect(page).toMatchObject({ title: "My UI", nav: { label: "My UI", group: "Tools" } });
    expect(snapshot().modules.map((x) => x.id)).toContain("frame:ui");
  });
  it("says a frame with no permissions asks for none", () => {
    const [s] = registerFrames([frame({ permissions: [], engine: undefined })]);
    expect(s.message).toMatch(/no permissions/);
  });
  it("shows an entry that does not parse as failed, and still registers the others", () => {
    const out = registerFrames([frame({ id: "bad", permissions: ["root"] }), frame({ id: "engineless", permissions: ["engine"], engine: undefined }), frame({ id: "good" })]);
    expect(out.map((s) => [s.id, s.state])).toEqual([["frame:bad", "failed"], ["frame:engineless", "failed"], ["frame:good", "loaded"]]);
    expect(out[0].message).toMatch(/unknown permission/);
    expect(pageForPath(snapshot().pages, "/ext/bad")).toBeUndefined();
    expect(pageForPath(snapshot().pages, "/ext/good")).toBeDefined();
  });
  it("does not take a path another page holds", () => {
    hostApiFor("module-a").registerPage({ path: "/ext/ui", title: "A", component: () => null });
    const [s] = registerFrames([frame()]);
    expect(s.state).toBe("failed");
    expect(s.message).toMatch(/already belongs to module-a/);
    expect(pageForPath(snapshot().pages, "/ext/ui")?.title).toBe("A");
  });
});

describe("loadAll with frames", () => {
  const deps = (over: Partial<LoaderDeps> & { frames?: ManifestFrame[] } = {}): LoaderDeps => ({
    fetchManifest: async () => ({
      modules: [{ id: "m", url: "/m.js", hostApi: HOST_API, build: HOST_BUILD }],
      frames: over.frames ?? [frame()],
    }),
    importModule: async () => ({ register: () => {} }),
    addStylesheet: vi.fn(),
    registerFrames,
    ...over,
  });

  it("loads modules and frames together", async () => {
    const out = await loadAll(deps());
    expect(out.map((s) => [s.id, s.state])).toEqual([["m", "loaded"], ["frame:ui", "loaded"]]);
  });
  it("a manifest from before frames has none, and a loader without registerFrames ignores them", async () => {
    expect(await loadAll(deps({ fetchManifest: async () => ({ modules: [] }) }))).toEqual([]);
    const out = await loadAll(deps({ registerFrames: undefined }));
    expect(out.map((s) => s.id)).toEqual(["m"]);
  });
  it("a failure while registering frames hides no module", async () => {
    const out = await loadAll(deps({ registerFrames: () => { throw new Error("boom"); } }));
    expect(out.map((s) => [s.id, s.state])).toEqual([["m", "loaded"]]);
  });
  it("a module that fails hides no frame", async () => {
    const out = await loadAll(deps({ importModule: async () => { throw new Error("404"); } }));
    expect(out.map((s) => [s.id, s.state])).toEqual([["m", "failed"], ["frame:ui", "loaded"]]);
  });
});

describe("ExtFramePage before any answer", () => {
  const html = (f: ManifestFrame) => renderToStaticMarkup(<ExtFramePage frame={f} />);

  it("asks first, naming what it may do, and shows no frame", () => {
    const out = html(frame());
    expect(out).toContain("asks for permission");
    expect(out).toContain("tts_webui_extension.kokoro");
    expect(out).toContain("Allow and open");
    expect(out).not.toContain("<iframe");
  });
  it("shows an entry that does not parse as an error, not a frame", () => {
    const out = html(frame({ permissions: ["root"] }));
    expect(out).toContain("was not loaded");
    expect(out).not.toContain("<iframe");
  });
  it("a frame with no permissions needs no answer (it goes on to load)", () => {
    const out = html(frame({ permissions: [], engine: undefined }));
    expect(out).not.toContain("asks for permission");
    expect(out).toContain("Loading");
  });
});
