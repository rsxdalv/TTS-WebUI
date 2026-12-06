// @vitest-environment node
// The Kokoro extension page (examples/ext-page-kokoro-react): the built-in Kokoro page in the page format. The common port
// checks are in portBaseline.ts; this file adds what is particular to Kokoro.
import { describe, expect, it } from "vitest";
import { initialKokoroParams } from "../tabs/KokoroParams";
import { find, portBaseline } from "./portBaseline";

const base = await portBaseline({
  example: "ext-page-kokoro-react",
  defaults: initialKokoroParams,
  route: "/api/gradio/kokoro_generate",
  omit: ["use_random_seed"],
  answer: { audio: { data: "/a.wav" }, tokens: "t", metadata: { text: "hi", voice: "af_heart", speed: 1, model_name: "hexgrad/Kokoro-82M", use_gpu: true, seed: 5 }, folder_root: "r" },
});

describe("the Kokoro extension page", () => {
  it("offers the built-in page's 53 voices, and the custom box writes the same field", () => {
    const root = base.built.page.root;
    const select = find(root, (n) => n.type === "Select" && n.props?.bind === "voice");
    expect(select.props.options).toHaveLength(53);
    expect(select.props.options[0]).toEqual({ value: "af_heart", label: "🇺🇸 🚺 Heart ❤️" });
    expect(find(root, (n) => n.type === "TextInput" && n.props?.bind === "voice")).toBeTruthy();
    const speed = find(root, (n) => n.type === "Slider" && n.props?.bind === "speed");
    expect([speed.props.min, speed.props.max, speed.props.step, speed.props.decimals]).toEqual([0.25, 4, 0.05, 2]);
  });

  it("History cards are labelled by the text", () => {
    expect(find(base.built.page.root, (n) => n.type === "History").props.labelKey).toBe("text");
  });
});
