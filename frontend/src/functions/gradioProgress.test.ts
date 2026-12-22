import { afterEach, describe, expect, it, vi } from "vitest";
import { elapsedText, gradioFetch, PROGRESS_HEADER, progressPath, progressText } from "./gradioProgress";

describe("gradioFetch", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };

  it("names the call's progress on an engine call, with the id the page then reads", async () => {
    const fetch = stub();
    await gradioFetch("/api/gradio/bark", { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
    const init = fetch.mock.calls[0][1]!;
    const headers = init.headers as Record<string, string>;
    expect(headers[PROGRESS_HEADER]).toMatch(/^[0-9a-f]{32}$/);
    expect(headers["Content-Type"]).toBe("application/json");
    expect(init.body).toBe("{}");
    expect(progressPath()).toBe(`/api/go-data/gradio-progress?id=${headers[PROGRESS_HEADER]}`);
  });

  it("leaves every other call as it is", async () => {
    const fetch = stub();
    const init = { method: "POST" };
    await gradioFetch("/api/go-data/openai/speech", init);
    expect(fetch.mock.calls[0]).toEqual(["/api/go-data/openai/speech", init]);
  });
});

describe("progressText", () => {
  it("shows the percentage and the engine's words, whichever there are", () => {
    expect(progressText({ running: true, fraction: 0.456, desc: "Sampling" })).toBe("45% · Sampling");
    expect(progressText({ running: true, fraction: null, desc: "Loading" })).toBe("Loading");
    expect(progressText({ running: true, fraction: 0, desc: "" })).toBe("0%");
  });
  it("is empty when the engine reports nothing", () => {
    expect(progressText(null)).toBe("");
    expect(progressText({ running: false, fraction: null, desc: "" })).toBe("");
    expect(progressText({ running: true, fraction: null, desc: "" })).toBe("");
  });
});

describe("elapsedText", () => {
  it("counts minutes and hours", () => {
    expect(elapsedText(0)).toBe("0:00");
    expect(elapsedText(7.9)).toBe("0:07");
    expect(elapsedText(750)).toBe("12:30");
    expect(elapsedText(3723)).toBe("1:02:03");
  });
});
