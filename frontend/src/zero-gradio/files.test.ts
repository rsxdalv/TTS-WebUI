import { describe, expect, it } from "vitest";
import { fileUrl } from "./files";

describe("fileUrl", () => {
  it("keeps a relative reference on the backend's own address (the shim)", () => {
    expect(fileUrl("http://127.0.0.1:9102", { url: "/gradio_api/file/abc/audio.wav" })).toBe(
      "http://127.0.0.1:9102/gradio_api/file/abc/audio.wav"
    );
  });

  it("moves an absolute reference onto the base (Gradio names its own address)", () => {
    expect(
      fileUrl("/pkg", { url: "http://127.0.0.1:55555/gradio_api/file=C:/tmp/a.wav" })
    ).toBe("/pkg/gradio_api/file=C:/tmp/a.wav");
  });

  it("does not repeat the router prefix when the backend already answers with it", () => {
    expect(fileUrl("/pkg", { url: "/pkg/gradio_api/file=/tmp/a.wav" })).toBe("/pkg/gradio_api/file=/tmp/a.wav");
    expect(fileUrl("/pkg/", { url: "http://h/pkg/gradio_api/file=/tmp/a.wav" })).toBe("/pkg/gradio_api/file=/tmp/a.wav");
  });

  it("returns null for nothing", () => {
    expect(fileUrl("/pkg", null)).toBeNull();
    expect(fileUrl("/pkg", {})).toBeNull();
  });
});
