// @vitest-environment node
// The Vocos extension page (examples/ext-page-vocos-react): the two built-in Vocos pages (wav, and NPZ from Bark) as one page
// with two tabs, because a package has one ui/ folder. The common port checks are in portBaseline.ts.
import { describe, expect, it } from "vitest";
import { initialState } from "../tabs/VocosParams";
import { find, portBaseline } from "./portBaseline";

const file = { name: "a.wav", data: "/a.wav", url: "/a.wav" };

const base = await portBaseline({
  example: "ext-page-vocos-react",
  defaults: initialState,
  route: "/api/gradio/vocos_wav",
  omit: ["npz_file", "wav_output", "npz_output", "encodec_output", "tab"],
  extraState: ["npz_file", "wav_output", "npz_output", "encodec_output", "tab"],
  answer: file,
});

const button = (label: string, tab: string) => {
  const t = find(base.built.page.root, (n) => n.type === "Tab" && n.props?.id === tab);
  return find(t, (n) => n.type === "Button" && JSON.stringify(n.children).includes(label));
};

describe("the Vocos extension page", () => {
  it("is one page with a Wav tab and an NPZ tab, and uses no history", () => {
    const tabs = find(base.built.page.root, (n) => n.type === "Tabs");
    expect(tabs.children.map((t: any) => t.props.id)).toEqual(["wav", "npz"]);
    expect(find(base.built.page.root, (n) => n.type === "History")).toBeUndefined();
  });

  it("offers the built-in page's four bandwidths", () => {
    const radio = find(base.built.page.root, (n) => n.type === "Radio" && n.props?.bind === "bandwidth");
    expect(radio.props.options.map((o: any) => o.value)).toEqual(["1.5", "3.0", "6.0", "12.0"]);
  });

  it("Restore sends audio and bandwidth only, and keeps the bare file the route answers", async () => {
    const h = base.run(file);
    await h.runAction(button("Restore with Vocos", "wav").props.onClick);
    expect(h.box.error).toBe("");
    expect(h.box.calls).toEqual([{ url: "/api/gradio/vocos_wav", body: { audio: initialState.audio, bandwidth: "1.5" } }]);
    expect(h.box.state.wav_output).toEqual(file);
  });

  it("the NPZ buttons send the file and keep their own results; both wait for a file", async () => {
    const decode = button("Decode with Encodec", "npz");
    const restore = button("Restore with Vocos", "npz");
    expect(decode.props.disabled).toBe("!npz_file");
    expect(restore.props.disabled).toBe("!npz_file");
    const h = base.run(file);
    h.box.state = { ...h.box.state, npz_file: "file-input-cache/a.npz" };
    await h.runAction(restore.props.onClick);
    await h.runAction(decode.props.onClick);
    expect(h.box.error).toBe("");
    expect(h.box.calls).toEqual([
      { url: "/api/gradio/vocos_npz", body: { npz_file: "file-input-cache/a.npz" } },
      { url: "/api/gradio/encodec_decode", body: { npz_file: "file-input-cache/a.npz" } },
    ]);
    expect(h.box.state.npz_output).toEqual(file);
    expect(h.box.state.encodec_output).toEqual(file);
    expect(h.box.state.wav_output).toBeNull();
  });

  it("maps the NPZ functions to the host's routes", () => {
    expect(base.record.ext.npz.url).toBe("/api/gradio/vocos_npz");
    expect(base.record.ext.encodec.url).toBe("/api/gradio/encodec_decode");
  });
});
