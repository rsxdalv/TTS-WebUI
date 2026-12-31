import { afterEach, describe, expect, it, vi } from "vitest";
import { askCore, probeConfig, servedElsewhere } from "./useBackend";
import { samePageOn } from "./useNormalUrl";

const PKG = "tts_webui_extension.chatterbox";

afterEach(() => {
  vi.unstubAllGlobals();
});

const answering = (body: string, status = 200) => {
  const f = vi.fn(async (_url: string) => new Response(body, { status }));
  vi.stubGlobal("fetch", f);
  return f;
};

describe("an engine's backend", () => {
  it("is asked of the core on the control port, one process at a time", async () => {
    const f = answering('{"state":"ready"}');
    expect(await askCore(PKG, "shim")).toEqual({ kind: "elsewhere" });
    expect(f.mock.calls[0][0]).toBe(`/api/go-data/engines/${PKG}?variant=shim`);
    for (const state of ["stopped", "starting", "failed", "exited"]) {
      answering(JSON.stringify({ state }));
      expect(await askCore(PKG, "gradio")).toEqual({ kind: "down" });
    }
    answering('{"error":"unknown engine"}', 404);
    expect(await askCore(PKG, "gradio")).toEqual({ kind: "down" });
  });

  it("is probed at its address elsewhere, where the app's own HTML means nothing is there", async () => {
    answering('{"components":[],"dependencies":[]}');
    expect((await probeConfig(`/${PKG}`)).kind).toBe("up");
    answering("<!doctype html>");
    expect(await probeConfig(`/${PKG}`)).toEqual({ kind: "down" });
  });

  it("is out of the control port's reach only at the router's own addresses", () => {
    expect(servedElsewhere("control", PKG, "gradio", `/${PKG}`)).toBe(true);
    expect(servedElsewhere("control", PKG, "shim", `/zero-gradio/shim/${PKG}`)).toBe(true);
    expect(servedElsewhere("control", PKG, "gradio", "http://127.0.0.1:7860")).toBe(false);
    expect(servedElsewhere("app", PKG, "gradio", `/${PKG}`)).toBe(false);
    expect(servedElsewhere("unknown", PKG, "gradio", `/${PKG}`)).toBe(false);
  });
});

describe("the link from the control port", () => {
  it("is the same page on the app's port, at the host this browser uses", () => {
    const here = { hostname: "localhost", pathname: "/python/chatterbox", search: "?stage=classic" };
    expect(samePageOn("http://127.0.0.1:7770", here)).toBe("http://localhost:7770/python/chatterbox?stage=classic");
    expect(samePageOn("https://127.0.0.1:8443", { ...here, hostname: "192.168.1.5", search: "" })).toBe("https://192.168.1.5:8443/python/chatterbox");
  });
});
