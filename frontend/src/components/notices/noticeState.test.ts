import { describe, expect, it } from "vitest";
import { closeActionOf, loadLater, pickNotice, saveLater } from "./noticeState";
import type { Notice } from "./registry";

const notice = (id: string, extra: Partial<Notice> = {}): Notice => ({
  id,
  kind: "setup",
  priority: 10,
  title: id,
  render: () => null,
  ...extra,
});

describe("pickNotice", () => {
  it("takes the highest priority first, then the id", () => {
    const all = [notice("b", { priority: 10 }), notice("a", { priority: 10 }), notice("c", { priority: 100 })];
    expect(pickNotice(all, new Set())?.id).toBe("c");
    expect(pickNotice(all, new Set(["c"]))?.id).toBe("a");
  });
  it("skips stored and postponed ids, and what shouldShow refuses", () => {
    const all = [notice("a", { priority: 3 }), notice("b", { priority: 2, shouldShow: () => false }), notice("c", { priority: 1 })];
    expect(pickNotice(all, new Set(["a"]))?.id).toBe("c");
    expect(pickNotice(all, new Set(["a", "c"]))).toBeNull();
  });
  it("shows a reopened notice whatever is stored", () => {
    const all = [notice("a"), notice("b", { priority: 1 })];
    expect(pickNotice(all, new Set(["a", "b"]), "b")?.id).toBe("b");
    expect(pickNotice(all, new Set(["a", "b"]), "gone")).toBeNull();
  });
});

describe("closing", () => {
  it("is later for a setup notice and dismiss for a once-notice", () => {
    expect(closeActionOf(notice("a"))).toBe("later");
    expect(closeActionOf(notice("a", { once: true }))).toBe("dismiss");
  });
  it("keeps the postponed ids in the tab's storage", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    expect(loadLater(store).size).toBe(0);
    saveLater(new Set(["a", "b"]), store);
    expect([...loadLater(store)].sort()).toEqual(["a", "b"]);
    data.set("tts-webui.notices.later", "not json");
    expect(loadLater(store).size).toBe(0);
  });
});
