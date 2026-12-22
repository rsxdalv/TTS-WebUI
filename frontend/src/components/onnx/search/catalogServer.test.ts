import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SERVER } from "./api";
import { readCatalogServer, setCatalogServer } from "./catalogServer";

const kept = new Map<string, string>();
vi.stubGlobal("window", {
  localStorage: {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  },
  dispatchEvent: () => true,
});

afterEach(() => setCatalogServer(""));
afterAll(() => vi.unstubAllGlobals());

describe("catalog server", () => {
  it("is the app's own until another is saved", () => {
    expect(readCatalogServer()).toBe(DEFAULT_SERVER);
  });

  it("keeps a saved address, without spaces or a trailing slash", () => {
    setCatalogServer("  http://localhost:8090/ ");
    expect(readCatalogServer()).toBe("http://localhost:8090");
  });

  it("goes back to the default when emptied", () => {
    setCatalogServer("http://localhost:8090");
    setCatalogServer("  ");
    expect(readCatalogServer()).toBe(DEFAULT_SERVER);
  });
});
