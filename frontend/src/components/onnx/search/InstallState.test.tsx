import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InstallState, updateAvailable } from "./InstallState";
import { progressAfter } from "./installProgress";
import type { Entry, RowContext } from "./types";
import { diskWarning } from "./useDisk";

const entry = { name: "a.tar.bz2", package: "onnx-a", url: "https://x/a.tar.bz2", sha256: "bb", size: 100, runnable: true } as Entry;
const installed = { package: "onnx-a", user: true, url: "https://x/a.tar.bz2", sha256: "aa" };
const render = (ctx: Partial<RowContext>) =>
  renderToStaticMarkup(
    <InstallState entry={entry} ctx={{ installed: {}, installing: false, privileges: null, install: null, ...ctx } as RowContext}>
      <button>child</button>
    </InstallState>,
  );

describe("InstallState", () => {
  it("shows only the row's own button when there is nothing to say", () => {
    expect(render({})).toBe("<button>child</button>");
  });

  it("replaces the button with the progress while this model downloads", () => {
    const html = render({ install: { name: entry.name, lines: [], state: "running", progress: 0.4 } });
    expect(html).toContain("Downloading 40%");
    expect(html).toContain('aria-valuenow="40"');
    expect(html).not.toContain("child");
    expect(render({ install: { name: "other", lines: [], state: "running" } })).toContain("child");
  });

  it("says installed, and update available only when the file changed", () => {
    const stale = render({ installed: { "onnx-a": installed as never } });
    expect(stale).toContain("Installed");
    expect(stale).toContain("Update available");
    expect(stale).toContain("child");
    expect(updateAvailable(entry, { ...installed, sha256: "BB" } as never)).toBe(false);
    expect(updateAvailable(entry, { ...installed, url: "https://elsewhere" } as never)).toBe(false);
    expect(updateAvailable(entry, { ...installed, user: false } as never)).toBe(false);
    expect(updateAvailable(entry, { ...installed, sha256: undefined } as never)).toBe(false);
  });
});

describe("progressAfter", () => {
  it("follows the Go side's lines", () => {
    expect(progressAfter("Downloading Amy from https://x", undefined)).toBe(0);
    expect(progressAfter("Amy: 45% of 120 MB", 0)).toBe(0.45);
    expect(progressAfter("something else", 0.45)).toBe(0.45);
    expect(progressAfter("Checksum matches abc", 1)).toBeUndefined();
  });
});

describe("diskWarning", () => {
  const GiB = 1024 ** 3;
  const disk = (free: number) => ({ path: "C:", free, total: 100 * GiB, known: true });
  it("warns when it will not fit, or a large model leaves little", () => {
    expect(diskWarning(GiB, disk(2 * GiB))?.level).toBe("full");
    expect(diskWarning(GiB, disk(4 * GiB))?.level).toBe("low");
    expect(diskWarning(GiB, disk(50 * GiB))).toBeNull();
    expect(diskWarning(10 * 1024 ** 2, disk(GiB))).toBeNull();
    expect(diskWarning(0, disk(0))).toBeNull();
    expect(diskWarning(GiB, null)).toBeNull();
  });
});
