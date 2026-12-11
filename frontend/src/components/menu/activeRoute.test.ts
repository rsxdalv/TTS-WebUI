import { describe, expect, it } from "vitest";
import type { Route } from "../Header";
import { contains, isCurrent, sameLocation } from "./activeRoute";

describe("sameLocation", () => {
  it("compares the path, and the link's search parameters with the address's", () => {
    expect(sameLocation("/tools/engine?pkg=a.kitten", "/tools/engine?pkg=a.kitten")).toBe(true);
    expect(sameLocation("/tools/engine?pkg=a.kitten", "/tools/engine?pkg=a.other")).toBe(false);
    expect(sameLocation("/tools/engine?pkg=a.kitten", "/tools/engine")).toBe(false);
    expect(sameLocation("/tools/engine?pkg=a.kitten", "/tools/engine?x=1&pkg=a.kitten")).toBe(true);
    expect(sameLocation("/tools/engine?pkg=a.kitten", "/other?pkg=a.kitten")).toBe(false);
  });
  it("matches a link without a search string whatever the address's, as before", () => {
    expect(sameLocation("/onnx", "/onnx")).toBe(true);
    expect(sameLocation("/onnx", "/onnx?x=1")).toBe(true);
    expect(sameLocation("/onnx", "/onnx-search")).toBe(false);
  });
  it("never matches a folder anchor", () => {
    expect(sameLocation("/onnx#piper", "/onnx")).toBe(false);
  });
  it("reads an encoded package", () => {
    expect(sameLocation("/onnx/onnx%3Akitten-mini", "/onnx/onnx%3Akitten-mini")).toBe(true);
  });
});

describe("isCurrent", () => {
  const gradio: Route = { href: "/tools/engine?pkg=k", text: "Python · Gradio tab" };
  const kitten: Route = {
    href: "/tools/engine?pkg=k",
    text: "Kitten TTS",
    subroutes: [gradio, { href: "/onnx/x", text: "ONNX" }],
  };
  it("highlights the link below an entry that opens the same address, not the entry", () => {
    expect(isCurrent(gradio, "/tools/engine?pkg=k")).toBe(true);
    expect(isCurrent(kitten, "/tools/engine?pkg=k")).toBe(false);
    expect(contains(kitten, "/tools/engine?pkg=k")).toBe(true);
  });
  it("highlights the entry itself when it opens the page alone", () => {
    const plain: Route = { href: "/tools/engine?pkg=p", text: "Piper TTS" };
    expect(isCurrent(plain, "/tools/engine?pkg=p")).toBe(true);
    expect(isCurrent(plain, "/tools/engine?pkg=k")).toBe(false);
  });
  it("gives way to a more exact link elsewhere in the menu", () => {
    const page: Route = { href: "/onnx-transcribe", text: "Transcribe (ONNX)", yieldsTo: ["/onnx-transcribe?model=a"] };
    expect(isCurrent(page, "/onnx-transcribe?model=a")).toBe(false);
    expect(isCurrent(page, "/onnx-transcribe?model=b")).toBe(true);
    expect(isCurrent(page, "/onnx-transcribe")).toBe(true);
  });
  it("highlights an entry whose own link is not below it", () => {
    expect(isCurrent(kitten, "/onnx/x")).toBe(false);
    expect(isCurrent({ href: "/onnx", text: "ONNX", subroutes: [{ href: "/onnx/a", text: "a" }] }, "/onnx")).toBe(true);
  });
});
