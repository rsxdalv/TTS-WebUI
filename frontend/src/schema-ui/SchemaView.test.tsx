import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SchemaView } from "./SchemaView";
import demo from "./pages/demo.json";

// The server render runs no effects: the page's "running" and the download's answer are given, and this checks what is drawn.
const state = vi.hoisted(() => ({ busy: false }));
const hook = vi.hoisted(() => vi.fn());
vi.mock("../hooks/useHfDownload", () => ({ useHfDownload: hook }));
vi.mock("./runtime", async (original) => {
  const real = await original<typeof import("./runtime")>();
  return { ...real, useEnginePageRuntime: (...a: Parameters<typeof real.useEnginePageRuntime>) => ({ ...real.useEnginePageRuntime(...a), busy: state.busy }) };
});

const options = { trust: "trusted" as const, resolveExt: () => undefined };
const download = { downloading: true, bytes: 1024, files: [{ repo: "org/model", bytes: 1024, modified: 1 }] };

describe("a schema page whose button runs an action", () => {
  beforeEach(() => {
    hook.mockReset();
    hook.mockImplementation((active: boolean) => (active ? download : null));
  });

  it("says a model is downloading while the action runs", () => {
    state.busy = true;
    const out = renderToStaticMarkup(<SchemaView json={demo} options={options} />);
    expect(out).toContain("download-notice");
    expect(out).toContain("org/model");
  });

  it("asks nothing while idle", () => {
    state.busy = false;
    expect(renderToStaticMarkup(<SchemaView json={demo} options={options} />)).not.toContain("download-notice");
    expect(hook).not.toHaveBeenCalledWith(true);
  });
});
