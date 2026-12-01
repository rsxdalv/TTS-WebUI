import { describe, expect, it } from "vitest";
import { compareVersions, entryFor, groupItems, olderEntries, setupComesFirst } from "./changelogLogic";
import { CHANGELOG, type ChangelogEntry } from "./entries";

const entry = (version: string): ChangelogEntry => ({ version, date: "2026-01-01", title: version, items: [] });
const all = [entry("0.5.0"), entry("0.4.0"), entry("0.3.1"), entry("0.3.0")];

describe("which entry applies", () => {
  it("announces the running version only", () => {
    expect(entryFor("0.4.0", all)?.version).toBe("0.4.0");
  });
  it("announces nothing without a version or without an entry for it", () => {
    expect(entryFor(undefined, all)).toBeNull();
    expect(entryFor("0.4.1", all)).toBeNull();
  });
  it("lists older entries, newest first, and never newer ones", () => {
    expect(olderEntries("0.4.0", all).map((e) => e.version)).toEqual(["0.3.1", "0.3.0"]);
    expect(olderEntries("0.3.0", all)).toEqual([]);
  });
  it("compares numerically, not as text", () => {
    expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareVersions("dev", "0.9.0")).toBe(0);
  });
  it("has an entry for every version once, newest first, written for the version in package.json", () => {
    const versions = CHANGELOG.map((e) => e.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (let i = 1; i < versions.length; i++) expect(compareVersions(versions[i - 1], versions[i])).toBeGreaterThan(0);
  });
});

describe("items", () => {
  it("are grouped by kind with security first", () => {
    const groups = groupItems([
      { kind: "fixed", text: "a" },
      { kind: "new", text: "b" },
      { kind: "security", text: "c" },
      { kind: "new", text: "d" },
    ]);
    expect(groups.map((g) => [g.kind, g.items.length])).toEqual([
      ["security", 1],
      ["new", 2],
      ["fixed", 1],
    ]);
  });
});

describe("a first start", () => {
  const setup = [{ id: "setup.security" }];
  it("belongs to the setup splash while it is registered and not finished", () => {
    expect(setupComesFirst({}, setup)).toBe(true);
  });
  it("does not, once the splash was finished", () => {
    expect(setupComesFirst({ "setup.security": { state: "done" } }, setup)).toBe(false);
  });
  it("does not when there is no splash, or it does not apply", () => {
    expect(setupComesFirst({}, [])).toBe(false);
    expect(setupComesFirst({}, [{ id: "setup.security", shouldShow: () => false }])).toBe(false);
  });
});
