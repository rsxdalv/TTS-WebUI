import { beforeEach, describe, expect, it, vi } from "vitest";

const getNotices = vi.fn();
const putNotice = vi.fn(async () => ({}));
vi.mock("../noticeApi", () => ({ getNotices, putNotice }));

// before: what other modules do at load, ahead of the changelog (which also registers when it loads)
const load = async (before?: (registry: typeof import("../registry")) => void) => {
  vi.resetModules();
  const registry = await import("../registry");
  before?.(registry);
  const changelog = await import("./changelogNotice");
  return { registry, changelog };
};

beforeEach(() => {
  getNotices.mockReset();
  putNotice.mockClear();
});

describe("registerChangelog", () => {
  it("registers the notice of the running version, once-shown and low priority", async () => {
    getNotices.mockResolvedValue({});
    const { registry, changelog } = await load();
    await changelog.registerChangelog("0.4.0");
    const n = registry.registeredNotices().find((x) => x.id === "changelog.0.4.0");
    expect(n).toMatchObject({ kind: "changelog", priority: 10, once: true });
    expect(putNotice).not.toHaveBeenCalled();
  });

  it("marks it read without showing it while the setup splash is still to come", async () => {
    getNotices.mockResolvedValue({});
    // the setup module decides after a fetch: it registers later, and holds until then
    const { registry, changelog } = await load((r) =>
      r.holdNotices(
        new Promise<void>((resolve) =>
          setTimeout(() => {
            r.registerNotice({ id: "setup.security", kind: "setup", priority: 100, title: "s", render: () => null });
            resolve();
          }, 20),
        ),
      ),
    );
    await changelog.registerChangelog("0.4.0");
    expect(registry.registeredNotices().some((x) => x.id === "changelog.0.4.0")).toBe(false);
    expect(putNotice).toHaveBeenCalledWith("changelog.0.4.0", "dismissed");
  });

  it("shows nothing for a version without an entry, or when the stored state cannot be read", async () => {
    getNotices.mockResolvedValue({});
    const a = await load();
    await a.changelog.registerChangelog("9.9.9");
    expect(a.registry.registeredNotices().some((x) => x.kind === "changelog" && x.id.includes("9.9.9"))).toBe(false);
    getNotices.mockRejectedValue(new Error("down"));
    const b = await load();
    await b.changelog.registerChangelog("0.4.0");
    expect(b.registry.registeredNotices()).toEqual([]);
  });
});
