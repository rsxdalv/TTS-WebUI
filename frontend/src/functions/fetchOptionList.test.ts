import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOptionList } from "./fetchOptionList";

const answer = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

afterEach(() => vi.unstubAllGlobals());

describe("fetchOptionList", () => {
  it("returns the list the engine answers", async () => {
    answer(200, ["a.npz", "b.npz"]);
    expect(await fetchOptionList("/api/gradio/x")).toEqual(["a.npz", "b.npz"]);
  });

  it("returns no options for an engine that is not installed (502 with an error body)", async () => {
    answer(502, { data: { error: "engine tts_webui_extension.bark: engine is not installed" } });
    expect(await fetchOptionList("/api/gradio/x")).toEqual([]);
  });

  it("returns no options for an answer that is not a list, or a failed request", async () => {
    answer(200, { error: "nope" });
    expect(await fetchOptionList("/api/gradio/x")).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    expect(await fetchOptionList("/api/gradio/x")).toEqual([]);
  });
});
