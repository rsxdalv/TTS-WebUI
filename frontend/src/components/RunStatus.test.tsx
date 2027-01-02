import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RunStatus } from "./RunStatus";

// The server render runs no effects: what the clock and the two polls would say is given.
const elapsed = vi.hoisted(() => vi.fn());
const progress = vi.hoisted(() => vi.fn());
const download = vi.hoisted(() => vi.fn());
vi.mock("../hooks/useElapsed", () => ({ useElapsed: elapsed }));
vi.mock("../hooks/useGradioProgress", () => ({ useGradioProgress: progress }));
vi.mock("../hooks/useHfDownload", () => ({ useHfDownload: download }));

describe("RunStatus", () => {
  beforeEach(() => {
    elapsed.mockReset().mockReturnValue(65);
    progress.mockReset().mockReturnValue(null);
    download.mockReset().mockReturnValue(null);
  });

  it("renders nothing and asks nothing while idle", () => {
    expect(renderToStaticMarkup(<RunStatus busy={false} gradio />)).toBe("");
    expect(progress).toHaveBeenCalledWith(false);
  });

  it("shows only the elapsed time for an engine that reports nothing", () => {
    const out = renderToStaticMarkup(<RunStatus busy gradio />);
    expect(out).toContain("Running for 1:05");
    expect(out).not.toContain("run-progress");
    expect(out).not.toContain("download-notice");
  });

  it("shows the engine's progress and the download", () => {
    progress.mockReturnValue({ running: true, fraction: 0.5, desc: "Sampling" });
    download.mockReturnValue({ downloading: true, bytes: 1024, files: [{ repo: "org/model", bytes: 1024, modified: 1 }] });
    const out = renderToStaticMarkup(<RunStatus busy gradio />);
    expect(out).toContain("50% · Sampling");
    expect(out).toContain('role="progressbar"');
    expect(out).toContain("org/model");
  });

  it("draws no bar without a fraction", () => {
    progress.mockReturnValue({ running: true, fraction: null, desc: "Loading" });
    const out = renderToStaticMarkup(<RunStatus busy gradio />);
    expect(out).toContain("Loading");
    expect(out).not.toContain('role="progressbar"');
  });

  it("asks for no progress on a run that is not through Gradio", () => {
    renderToStaticMarkup(<RunStatus busy />);
    expect(progress).toHaveBeenCalledWith(false);
  });

  it("stays out of sight for the first second", () => {
    elapsed.mockReturnValue(0);
    expect(renderToStaticMarkup(<RunStatus busy />)).toMatch(/class="[^"]*\bhidden\b/);
  });
});
