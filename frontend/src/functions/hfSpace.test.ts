import { describe, expect, it } from "vitest";
import { framingAllowed, guessHost, parseSpaceId } from "./hfSpace";

const ME = "http://127.0.0.1:7770";

describe("framingAllowed", () => {
  it("allows a page with no rule", () => {
    expect(framingAllowed(null, null, ME)).toBe(true);
  });
  it("refuses what the Kokoro Spaces send: only huggingface.co and itself", () => {
    const csp = "frame-ancestors https://huggingface.co https://hexgrad-kokoro-tts.hf.space";
    expect(framingAllowed(csp, null, ME)).toBe(false);
  });
  it("allows an origin that is listed, and *", () => {
    expect(framingAllowed(`frame-ancestors ${ME}`, null, ME)).toBe(true);
    expect(framingAllowed("frame-ancestors *", null, ME)).toBe(true);
  });
  it("refuses 'none', DENY and SAMEORIGIN", () => {
    expect(framingAllowed("frame-ancestors 'none'", null, ME)).toBe(false);
    expect(framingAllowed(null, "DENY", ME)).toBe(false);
    expect(framingAllowed(null, "sameorigin", ME)).toBe(false);
  });
  it("reads frame-ancestors among other directives", () => {
    expect(framingAllowed("default-src 'self'; frame-ancestors 'none'; img-src *", null, ME)).toBe(false);
  });
});

describe("Space ids and addresses", () => {
  it("accepts owner/name only", () => {
    expect(parseSpaceId("remsky/Kokoro-TTS-Zero")).toEqual({ owner: "remsky", name: "Kokoro-TTS-Zero" });
    for (const bad of ["", "remsky", "a/b/c", "../x/y", "a b/c", "https://x.hf.space/", "a/b?x=1"]) {
      expect(parseSpaceId(bad)).toBeNull();
    }
  });
  it("builds the embed address the way Hugging Face does", () => {
    expect(guessHost("hexgrad/Kokoro-TTS")).toBe("https://hexgrad-kokoro-tts.hf.space");
    expect(guessHost("a.b/c_d")).toBe("https://a-b-c-d.hf.space");
  });
});
