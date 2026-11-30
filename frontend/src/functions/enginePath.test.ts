import { describe, expect, it } from "vitest";
import { enginePageHref, enginePkgOfHref, enginePkgOfSlug } from "./enginePath";

describe("enginePageHref", () => {
  it("is the name in the path for an extension package, with no dot in it", () => {
    expect(enginePageHref("tts_webui_extension.kitten_tts")).toBe("/python/kitten_tts");
    expect(enginePageHref("tts_webui_extension.whisper")).toBe("/python/whisper");
  });
  it("writes a package outside the prefix or with a dot in its name with ~ for the dots", () => {
    expect(enginePageHref("other.pkg")).toBe("/python/~other~pkg");
    expect(enginePageHref("tts_webui_extension.a.b")).toBe("/python/~tts_webui_extension~a~b");
    expect(enginePageHref("tts_webui_extension.")).toBe("/python/~tts_webui_extension~");
    expect(enginePageHref("plain")).toBe("/python/~plain");
  });
  it("has no dot in the last segment, whatever the package", () => {
    for (const pkg of ["tts_webui_extension.kitten_tts", "other.pkg", "plain", "a.b.c"]) {
      expect(enginePageHref(pkg).split("/").pop()).not.toContain(".");
    }
  });
});

describe("reading the address back", () => {
  const pkgs = ["tts_webui_extension.kitten_tts", "tts_webui_extension.a.b", "other.pkg", "plain", "tts_webui_extension."];
  it("gives the package from the path segment", () => {
    for (const pkg of pkgs) expect(enginePkgOfSlug(decodeURIComponent(enginePageHref(pkg).split("/")[2]))).toBe(pkg);
    expect(enginePkgOfSlug(undefined)).toBe("");
  });
  it("gives the package from a menu link, and nothing for another link", () => {
    for (const pkg of pkgs) expect(enginePkgOfHref(enginePageHref(pkg))).toBe(pkg);
    expect(enginePkgOfHref("/python")).toBe("");
    expect(enginePkgOfHref("/python#text-to-speech")).toBe("");
    expect(enginePkgOfHref("/onnx/tts_webui_onnx.kitten_nano")).toBe("");
    expect(enginePkgOfHref("/python/kitten_tts#more")).toBe("tts_webui_extension.kitten_tts");
  });
});
