import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InstallLog } from "./InstallLog";
import type { Install } from "./types";

const render = (install: Install | null) =>
  renderToStaticMarkup(<InstallLog install={install} onCancel={() => {}} onClose={() => {}} />);

describe("InstallLog", () => {
  it("draws nothing without an install", () => {
    expect(render(null)).toBe("");
  });

  it("is a fixed popover with the log and Cancel while running", () => {
    const html = render({ name: "vits-piper-en_US-amy-low.tar.bz2", lines: ["downloading"], state: "running" });
    expect(html).toContain('role="dialog"');
    expect(html).toContain("fixed bottom-4 right-4");
    expect(html).toContain("Install vits-piper-en_US-amy-low");
    expect(html).not.toContain("tar.bz2");
    expect(html).toContain("downloading");
    expect(html).toContain("Hide the install log");
    expect(html).toContain("Cancel");
    expect(html).not.toContain("Close");
  });

  it("has a progress bar only while the size is known", () => {
    expect(render({ name: "a", lines: [], state: "running", progress: 0.45 })).toContain('aria-valuenow="45"');
    expect(render({ name: "a", lines: [], state: "running" })).not.toContain("progressbar");
    expect(render({ name: "a", lines: [], state: "done", progress: 1 })).not.toContain("progressbar");
  });

  it("offers Close once finished", () => {
    const html = render({ name: "a", lines: [], state: "failed" });
    expect(html).toContain("failed");
    expect(html).toContain("Close");
    expect(html).not.toContain("Cancel");
  });
});
