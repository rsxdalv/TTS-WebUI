import { describe, expect, it } from "vitest";
import type { Ext } from "../../launcher/extensions/types";
import { installedGroups } from "./groups";

const ext = (name: string, more: Partial<Ext> = {}): Ext => ({
  package_name: name.toLowerCase().replace(/ /g, "_"),
  name,
  description: "",
  website: "",
  extension_class: "text-to-speech",
  kind: "interface",
  proxy: "",
  builtin: false,
  installed: true,
  disabled: false,
  can_be_disabled: false,
  requires: [],
  requirements_state: [],
  ...more,
});

const lists = {
  entries: [
    ext("Kokoro"),
    ext("Bark", { disabled: true }),
    ext("Not Here", { installed: false }),
    ext("History", { builtin: true, installed: false, extension_class: "outputs" }),
    ext("ONNX runtime", { kind: "platform", extension_class: "platform" }),
    ext("audio.cpp", { kind: "platform", extension_class: "platform", installed: false }),
    ext("Whisper", { extension_class: "speech-to-text" }),
  ],
  addOns: [{ id: "hello", name: "Hello add-on", dir: "extensions-ui/hello", entry: "index.js", host_api: 1, build: "x" }],
  pages: [{ id: "bark-tts", name: "Bark page", pkg: "bark", dir: "d", ext: {}, permissions: { host: [], logic: [] }, has_logic: false }],
};

const shape = (query = "") => installedGroups(lists, query).map((g) => [g.id, g.items.map((i) => i.name)]);

describe("installedGroups", () => {
  it("lists only what is installed or built in, grouped, disabled ones included", () => {
    expect(shape()).toEqual([
      ["text-to-speech", ["Bark", "Kokoro"]],
      ["speech-to-text", ["Whisper"]],
      ["add-ons", ["Hello add-on"]],
      ["extension-pages", ["Bark page"]],
      ["platforms", ["ONNX runtime"]],
      ["built-in", ["History"]],
    ]);
  });

  it("searches every kind, and never finds what is not installed", () => {
    expect(shape("bark")).toEqual([
      ["text-to-speech", ["Bark"]],
      ["extension-pages", ["Bark page"]],
    ]);
    expect(shape("hello")).toEqual([["add-ons", ["Hello add-on"]]]);
    expect(shape("not here")).toEqual([]);
  });
});
