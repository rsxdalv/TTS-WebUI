import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Engine, type Config } from "./engine";
import { StatusBar } from "./ConfigRenderer";

// The server render runs no effects, so the poll is replaced by its answer: this checks what the view asks and draws.
const hook = vi.hoisted(() => vi.fn());
vi.mock("../hooks/useHfDownload", () => ({ useHfDownload: hook }));

const config: Config = {
  version: "5",
  layout: { id: 0, children: [] },
  components: [],
  dependencies: [{ id: 0, api_name: "generate", targets: [], inputs: [], outputs: [], trigger_after: null, backend_fn: true }],
};

const engine = () => {
  const e = new Engine("/pkg");
  e.config = config;
  return e;
};

const download = { downloading: true, bytes: 1024, files: [{ repo: "org/model", bytes: 1024, modified: 1 }] };

describe("StatusBar's download notice", () => {
  beforeEach(() => {
    hook.mockReset();
    hook.mockImplementation((active: boolean) => (active ? download : null));
  });

  it("says a model is downloading while a call runs", () => {
    const e = engine();
    e.busy.add(0);
    const out = renderToStaticMarkup(<StatusBar engine={e} />);
    expect(out).toContain("download-notice");
    expect(out).toContain("org/model");
    expect(hook).toHaveBeenCalledWith(true);
  });

  it("shows how long each call has been running, with the engine's own progress", () => {
    const e = engine();
    e.busy.add(0);
    e.started.set(0, Date.now() - 65_000);
    e.progress.set(0, { fraction: 0.5, desc: "Sampling" });
    const out = renderToStaticMarkup(<StatusBar engine={e} />);
    expect(out).toContain("1:05");
    expect(out).toContain("Sampling");
  });

  it("asks nothing when only a message is left over", () => {
    const e = engine();
    e.errors.push("boom");
    const out = renderToStaticMarkup(<StatusBar engine={e} />);
    expect(out).toContain("boom");
    expect(out).not.toContain("download-notice");
    expect(hook).toHaveBeenCalledWith(false);
  });
});
