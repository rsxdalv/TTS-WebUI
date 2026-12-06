import { describe, expect, it } from "vitest";
import { CONSENT_KEY, clearConsent, describePermissions, needsConsent, readConsent, writeConsent } from "./consent";
import type { FrameManifest } from "./protocol";

const memory = (initial?: string) => {
  let v: string | null = initial ?? null;
  return { getItem: () => v, setItem: (_k: string, x: string) => void (v = x), raw: () => v };
};

const m = (over: Partial<FrameManifest> = {}): FrameManifest => ({ id: "ui", title: "UI", permissions: ["toast", "engine"], engine: "a.kokoro", ...over });

describe("needsConsent", () => {
  it("a frame with no permissions needs no answer", () => {
    expect(needsConsent(undefined, m({ permissions: [], engine: undefined }))).toBe(false);
  });
  it("asks the first time", () => {
    expect(needsConsent(undefined, m())).toBe(true);
  });
  it("does not ask again for what was allowed", () => {
    expect(needsConsent({ permissions: ["toast", "engine"], engine: "a.kokoro" }, m())).toBe(false);
  });
  it("does not ask again when an update asks for less", () => {
    expect(needsConsent({ permissions: ["toast", "engine"], engine: "a.kokoro" }, m({ permissions: ["toast"], engine: undefined }))).toBe(false);
  });
  it("asks again when an update asks for more", () => {
    expect(needsConsent({ permissions: ["toast"] }, m({ permissions: ["toast", "nav"], engine: undefined }))).toBe(true);
  });
  it("asks again when the engine it may talk to changes", () => {
    expect(needsConsent({ permissions: ["engine"], engine: "a.kokoro" }, m({ permissions: ["engine"], engine: "a.other" }))).toBe(true);
  });
});

describe("the stored answer", () => {
  it("is written, read back, and cleared", () => {
    const s = memory();
    writeConsent(s, "ui", m());
    expect(readConsent(s, "ui")).toEqual({ permissions: ["toast", "engine"], engine: "a.kokoro" });
    expect(readConsent(s, "other")).toBeUndefined();
    clearConsent(s, "ui");
    expect(readConsent(s, "ui")).toBeUndefined();
  });
  it("keeps one frame's answer apart from another's", () => {
    const s = memory();
    writeConsent(s, "a", m({ id: "a", permissions: ["toast"], engine: undefined }));
    writeConsent(s, "b", m({ id: "b", permissions: ["nav"], engine: undefined }));
    expect(readConsent(s, "a")?.permissions).toEqual(["toast"]);
    expect(readConsent(s, "b")?.permissions).toEqual(["nav"]);
  });
  it("treats damaged storage as no answer", () => {
    for (const raw of ["not json", "[]", "null", '{"ui":5}', '{"ui":{"permissions":"all"}}', '{"ui":null}']) {
      expect(readConsent(memory(raw), "ui"), raw).toBeUndefined();
    }
  });
  it("drops permissions it does not know", () => {
    const s = memory(JSON.stringify({ ui: { permissions: ["toast", "root", 7] } }));
    expect(readConsent(s, "ui")?.permissions).toEqual(["toast"]);
  });
  it("does not read an answer from the prototype, and an id such as __proto__ is an ordinary key", () => {
    const s = memory();
    expect(readConsent(s, "constructor")).toBeUndefined();
    expect(readConsent(s, "__proto__")).toBeUndefined();
    writeConsent(s, "__proto__", m({ permissions: ["toast"], engine: undefined }));
    expect(readConsent(s, "__proto__")?.permissions).toEqual(["toast"]);
    expect(JSON.parse(s.raw()!)).toBeTypeOf("object");
    expect(CONSENT_KEY).toBe("tts-frame-consent");
  });
  it("survives a store that refuses to write", () => {
    const s = { getItem: () => null, setItem: () => { throw new Error("full"); } };
    expect(() => writeConsent(s, "ui", m())).not.toThrow();
    expect(() => clearConsent(s, "ui")).not.toThrow();
  });
});

describe("describePermissions", () => {
  it("names the engine and says what it cannot reach", () => {
    const text = describePermissions(m({ permissions: ["engine", "audio", "toast", "nav", "storage"] })).join("\n");
    expect(text).toContain("a.kokoro");
    expect(text).toMatch(/cannot reach anything else/);
    expect(text).toMatch(/other pages of this app/);
    expect(text).toMatch(/256 KB/);
  });
  it("gives one line per permission, in order", () => {
    expect(describePermissions(m({ permissions: ["toast", "nav"], engine: undefined }))).toHaveLength(2);
  });
});
