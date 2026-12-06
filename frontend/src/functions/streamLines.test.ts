import { afterEach, describe, expect, it, vi } from "vitest";
import { postStream } from "./streamLines";

/** A fetch that answers with these chunks of text (split anywhere, even in the middle of a line). */
const answer = (chunks: string[], init: { ok?: boolean; json?: unknown } = {}) => {
  const enc = new TextEncoder();
  let i = 0;
  const fake = vi.fn(async () => ({
    ok: init.ok ?? true,
    json: async () => init.json ?? {},
    body: {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: enc.encode(chunks[i++]) } : { done: true, value: undefined }),
      }),
    },
  }));
  vi.stubGlobal("fetch", fake);
  return fake;
};

afterEach(() => vi.unstubAllGlobals());

describe("postStream", () => {
  it("hands over each progress line and answers with ok of the last object", async () => {
    const f = answer([`{"line":"Downloading"}\n{"li`, `ne":"50%"}\n{"done":true,"ok":true}\n`]);
    const lines: string[] = [];
    expect(await postStream("/api/x", { a: 1 }, (l) => lines.push(l))).toBe(true);
    expect(lines).toEqual(["Downloading", "50%"]);
    const [path, init] = f.mock.calls[0] as unknown as [string, { method: string; body: string }];
    expect([path, init.method, init.body]).toEqual(["/api/x", "POST", '{"a":1}']);
  });

  it("is not ok when the last object says so, or says nothing", async () => {
    answer([`{"line":"Failed: no space"}\n{"done":true,"ok":false}\n`]);
    expect(await postStream("/api/x", {}, () => undefined)).toBe(false);
    answer([`{"line":"cut off"}\n`]);
    expect(await postStream("/api/x", {}, () => undefined)).toBe(false);
  });

  it("reads a last object that has no newline, and skips what is not JSON", async () => {
    answer([`garbage\n{"line":"a"}\n{"done":true,"ok":true}`]);
    const lines: string[] = [];
    expect(await postStream("/api/x", {}, (l) => lines.push(l))).toBe(true);
    expect(lines).toEqual(["a"]);
  });

  it("throws the server's message when it refuses before streaming", async () => {
    answer([], { ok: false, json: { error: "there is no removed audio.cpp runtime to restore" } });
    await expect(postStream("/api/x", {}, () => undefined)).rejects.toThrow("no removed audio.cpp runtime");
  });
});
