// @vitest-environment node
// The RVC extension page (examples/ext-page-rvc-react): the built-in RVC page in the page format. The common port checks are in
// portBaseline.ts; this file adds what is particular to RVC.
import { describe, expect, it } from "vitest";
import { initialState } from "../tabs/RVCParams";
import { find, portBaseline } from "./portBaseline";

// the one difference from the built-in defaults: a slider needs a number, so the semitone shift starts as 0, not "0"
const defaults = { ...initialState, pitch_up_key: 0 };

const answer = {
  audio: { data: "/a.wav" },
  metadata: { original_audio_path: "x.wav", index_path: "v.index", model_path: "v.pth", f0method: "rmvpe", f0up_key: "3", index_rate: 0.5, device: "cuda:0", is_half: false, filter_radius: 3, resample_sr: 0, rms_mix_rate: 0.25, protect: 0.33 },
};

const base = await portBaseline({
  example: "ext-page-rvc-react",
  defaults,
  route: "/api/gradio/rvc",
  omit: ["refresh"],
  extraState: ["refresh"],
  answer,
});

describe("the RVC extension page", () => {
  it("maps its menus and folder buttons to the host's RVC list and open routes", () => {
    if (!base.prepared.ok) throw new Error("not prepared");
    const urls = Object.fromEntries(["models", "indexes", "open_models", "open_indexes"].map((fn) => [fn, base.prepared.ok && base.prepared.options.resolveExt(fn)?.url]));
    expect(urls).toEqual({
      models: "/api/gradio/rvc_model_reload",
      indexes: "/api/gradio/rvc_index_reload",
      open_models: "/api/gradio/rvc_model_open",
      open_indexes: "/api/gradio/rvc_index_open",
    });
  });

  it("loads its menus with no body, and Refresh reloads them through `refresh`", async () => {
    const h = base.run(["a", "b"]);
    await h.loadData("models");
    await h.loadData("indexes");
    expect(h.box.data).toEqual({ models: ["a", "b"], indexes: ["a", "b"] });
    expect(h.box.calls.map((c) => c.body)).toEqual([{}, {}]); // `refresh` is omitted: the engine refuses a key it does not know
    const refresh = find(h.page.root, (n) => n.type === "Button" && n.props?.onClick?.args?.refresh);
    await h.runAction(refresh.props.onClick);
    expect(h.box.state.refresh).toBe(1);
  });

  it("the audio input's local_cache_file goes to the route as it is (the route unwraps it), with the rest of the built-in request", async () => {
    const h = base.run(answer);
    const audio = { __type: "local_cache_file", path: "file-input-cache/a.wav" };
    await h.generate({ ...h.box.state, original_audio: audio, model: "v", index: "v" });
    expect(h.box.calls[0].body).toMatchObject({ original_audio: audio, model: "v", index: "v", pitch_collection_method: "harvest", pitch_up_key: 0, search_feature_ratio: 0.66 });
    expect(Object.keys(h.box.calls[0].body)).not.toContain("refresh");
  });

  it("every name the route adds to an answer's metadata is a setting of the page, so use-parameters restores it", () => {
    const names = ["pitch_up_key", "pitch_collection_method", "index", "model", "search_feature_ratio", "filter_radius_pitch", "resample_sample_rate", "voice_envelope_normalizaiton", "protect_breath_sounds", "use_half_precision_model", "device"];
    for (const n of names) expect(Object.keys(base.built.page.state), n).toContain(n);
  });

  it("has the built-in page's five pitch methods and sliders", () => {
    const root = base.built.page.root;
    expect(find(root, (n) => n.type === "Radio" && n.props?.bind === "pitch_collection_method").props.options.map((o: any) => o.value)).toEqual(["harvest", "pm", "crepe", "rmvpe", "fcpe"]);
    const range = (bind: string) => { const s = find(root, (n) => n.type === "Slider" && n.props?.bind === bind).props; return [s.min, s.max, s.step]; };
    expect(range("pitch_up_key")).toEqual([-24, 24, 1]);
    expect(range("protect_breath_sounds")).toEqual([0, 0.5, 0.01]);
    expect(range("resample_sample_rate")).toEqual([0, 48000, 100]);
    expect(find(root, (n) => n.type === "FileInput" && n.props?.bind === "original_audio")).toBeTruthy();
  });
});
