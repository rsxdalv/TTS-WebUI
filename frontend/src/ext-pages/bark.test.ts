// @vitest-environment node
// The Bark extension page (examples/ext-page-bark-react): the four built-in Bark pages (generation, voice generation, voices,
// settings) as one page with four tabs, because a package has one ui/ folder. The common port checks are in portBaseline.ts.
import { describe, expect, it } from "vitest";
import { initialBarkPageState, initialState } from "../tabs/BarkGenerationParams";
import { initialState as voiceGenerationDefaults } from "../tabs/BarkVoiceGenerationParams";
import { initialBarkSettingsParams } from "../tabs/BarkSettingsParams";
import { find, portBaseline } from "./portBaseline";

const pageOnly = [
  "tab", "refresh", "voice_language", "voice_speaker", "voice_v2", "npz_audio", "voices_audio",
  "vg_tokenizer", "vg_use_gpu", "vg_audio", "vg_filename", "vg_preview",
  "text_use_gpu", "text_use_small", "coarse_use_gpu", "coarse_use_small", "fine_use_gpu", "fine_use_small", "codec_use_gpu", "settings_note",
];
// the built-in Generate page sends its whole state, but its route reads these ten (gradio.go, bark)
const routeFields = ["seed", "text", "burn_in_prompt", "text_temp", "waveform_temp", "max_length", "history_prompt", "history_prompt_semantic", "long_prompt_radio", "long_prompt_history_radio"];

const answer = {
  audio: { data: "/a.wav" },
  npz: "outputs/x/x.npz",
  folder_root: "outputs/x",
  metadata: { prompt: "hi", text: "hi", text_temp: 0.7, waveform_temp: 0.7, seed: "5", history_prompt: "voices/a.npz", history_prompt_npz: "voices/a.npz", burn_in_prompt: "", history_prompt_semantic: "" },
};
const file = { name: "a.wav", data: "/a.wav", url: "/a.wav" };

const base = await portBaseline({
  example: "ext-page-bark-react",
  defaults: initialState,
  route: "/api/gradio/bark",
  omit: ["use_random_seed", ...pageOnly],
  extraState: pageOnly,
  answer,
});

const root = base.built.page.root;
const tab = (id: string) => find(root, (n) => n.type === "Tab" && n.props?.id === id);
const buttonIn = (node: any, label: string) => find(node, (n) => n.type === "Button" && JSON.stringify(n.children ?? []).includes(label));
const inputIn = (node: any, type: string, bind: string) => find(node, (n) => n.type === type && n.props?.bind === bind);

describe("the Bark extension page", () => {
  it("is one page with the four built-in pages as tabs, and the Generate tab opens first", () => {
    const tabs = find(root, (n) => n.type === "Tabs");
    expect(tabs.children.map((t: any) => t.props.id)).toEqual(["generate", "voice", "voices", "settings"]);
    expect(base.built.page.state.tab).toBe("generate");
    // the history belongs to the Generate tab only
    expect(find(tab("generate"), (n) => n.type === "History")).toBeDefined();
    expect(find(tab("voice"), (n) => n.type === "History")).toBeUndefined();
  });

  it("the other tabs start from the built-in pages' defaults too", () => {
    const s = base.built.page.state as Record<string, unknown>;
    expect({ tokenizer: s.vg_tokenizer, use_gpu: s.vg_use_gpu }).toEqual({ tokenizer: voiceGenerationDefaults.tokenizer, use_gpu: voiceGenerationDefaults.use_gpu });
    expect((s.vg_audio as any).path).toBe(voiceGenerationDefaults.audio);
    for (const [k, v] of Object.entries(initialBarkSettingsParams)) if (k !== "load_models_on_startup") expect(s[k], k).toBe(v);
  });

  it("what send-to saves for a page that was never opened is the page's own state", () => {
    expect(initialBarkPageState).toEqual(base.built.page.state);
  });

  it("Generate's body holds exactly the fields the route reads", async () => {
    const h = base.run();
    await h.generate({ ...h.box.state });
    expect(Object.keys(h.box.calls[0].body).sort()).toEqual([...routeFields].sort());
  });

  it("offers the built-in page's slider ranges, prompt types and history choices", () => {
    const range = (bind: string) => { const n = inputIn(root, "Slider", bind); return [n.props.min, n.props.max, n.props.step, n.props.decimals]; };
    expect(range("text_temp")).toEqual([0, 1.2, 0.01, 2]);
    expect(range("waveform_temp")).toEqual([0, 1.2, 0.01, 2]);
    expect(range("max_length")).toEqual([0.1, 18, 0.1, 1]);
    expect(inputIn(root, "Radio", "long_prompt_radio").props.options).toEqual(["Short prompt (<15s)", "Split prompt by lines"]);
    expect(inputIn(root, "Radio", "long_prompt_history_radio").props.options).toEqual(["Use old generation as history", "or Use history prompt setting", "or Clear history"]);
  });

  it("the voice picker makes the history prompt the built-in picker makes", async () => {
    const h = base.run();
    const picker = inputIn(root, "Radio", "voice_language").props.onChange;
    expect(inputIn(root, "Radio", "voice_speaker").props.onChange).toEqual(picker);
    expect(inputIn(root, "Toggle", "voice_v2").props.onChange).toEqual(picker);
    const expected: Array<[Record<string, unknown>, string]> = [
      [{}, "v2/en_speaker_0"],
      [{ voice_language: "German", voice_speaker: "3" }, "v2/de_speaker_3"],
      [{ voice_language: "Chinese", voice_speaker: "9", voice_v2: false }, "zh_speaker_9"],
      [{ voice_language: "Japanese", voice_speaker: "1", voice_v2: true }, "v2/ja_speaker_1"],
    ];
    for (const [change, prompt] of expected) {
      h.box.state = { ...h.box.state, ...change };
      await h.runAction(picker);
      expect(h.box.state.history_prompt, JSON.stringify(change)).toBe(prompt);
    }
    // every language of the built-in picker is offered, in its order
    expect(inputIn(root, "Radio", "voice_language").props.options).toEqual(["English", "German", "Spanish", "French", "Hindi", "Italian", "Japanese", "Korean", "Polish", "Portuguese", "Russian", "Turkish", "Chinese"]);
  });

  it("the voice menus list the generations' files with no body, and Refresh reloads them", async () => {
    const h = base.run(["voices/a.npz", "outputs/x/x.npz"]);
    expect(base.record.ext.npz_list.omit).toEqual(["refresh"]);
    await h.loadData("npz");
    expect(h.box.calls).toEqual([{ url: "/api/gradio/reload_old_generation_dropdown", body: {} }]);
    expect(h.box.data.npz).toEqual(["voices/a.npz", "outputs/x/x.npz"]);
    const menu = find(root, (n) => n.type === "Select" && n.props?.bind === "history_prompt");
    expect(menu.props.options).toBe("$data.npz ?? []");
    expect(base.built.page.data.npz.deps).toEqual(["refresh"]);
    const refresh = find(tab("generate"), (n) => n.type === "Button" && n.props?.icon === "refresh-cw");
    await h.runAction(refresh.props.onClick);
    expect(h.box.state.refresh).toBe(1);
  });

  it("each menu's buttons clear it, play it as audio and save it to the voices, and wait for a choice", async () => {
    const generate = tab("generate");
    const play = buttonIn(generate, "Play as Audio");
    const save = buttonIn(generate, "Save to Voices");
    const clear = find(generate, (n) => n.type === "Button" && n.props?.icon === "x");
    expect(play.props.disabled).toBe("!history_prompt_semantic");
    expect(save.props.disabled).toBe("!history_prompt_semantic");

    const h = base.run(file);
    h.box.state = { ...h.box.state, history_prompt_semantic: "voices/a.npz" };
    await h.runAction(play.props.onClick);
    await h.runAction(save.props.onClick);
    expect(h.box.error).toBe("");
    expect(h.box.calls).toEqual([
      { url: "/api/gradio/encodec_decode", body: { npz_file: "voices/a.npz" } },
      { url: "/api/go-data/outputs-save-voice", body: { npz: "voices/a.npz" } },
    ]);
    expect(h.box.state.npz_audio).toEqual(file);
    await h.runAction(clear.props.onClick);
    expect(h.box.state.history_prompt_semantic).toBe("");
  });

  it("Voice Generation loads the tokenizer when it changes and makes a voice from the audio", async () => {
    const voice = tab("voice");
    const tokenizer = inputIn(voice, "Select", "vg_tokenizer");
    expect(tokenizer.props.options).toHaveLength(7);
    const h = base.run({ filename: "voices/new.npz", preview: file });
    await h.runAction(tokenizer.props.onChange);
    await h.runAction(buttonIn(voice, "Generate Bark Voice").props.onClick);
    expect(h.box.error).toBe("");
    expect(h.box.calls).toEqual([
      { url: "/api/gradio/bark_voice_tokenizer_load", body: { tokenizer: voiceGenerationDefaults.tokenizer, use_gpu: true } },
      { url: "/api/gradio/bark_voice_generate", body: { audio: { __type: "local_cache_file", path: voiceGenerationDefaults.audio }, use_gpu: true } },
    ]);
    expect(h.box.state.vg_filename).toBe("voices/new.npz");
    expect(h.box.state.vg_preview).toEqual(file);
    // "Use as voice" makes it both history prompts and goes back to Generate
    await h.runAction(buttonIn(voice, "Use as voice").props.onClick);
    expect(h.box.state).toMatchObject({ history_prompt: "voices/new.npz", history_prompt_semantic: "voices/new.npz", tab: "generate" });
  });

  it("the Voices tab lists voices from the host and each card plays and uses its own file", async () => {
    expect(base.built.page.data.voices).toEqual({ source: "ext:voices", deps: ["refresh"] });
    expect(base.record.ext.voices).toEqual({ url: "/api/go-data/bark-voices", method: "GET" });
    const card = find(tab("voices"), (n) => n.type === "For");
    expect(card.props.as).toBe("voice");
    const h = base.run(file);
    const voice = { filename: "voices/a.npz", url: "api/webui-generations/voices/a.npz" };
    await h.runAction(buttonIn(card, "Listen").props.onClick, { voice });
    expect(h.box.calls).toEqual([{ url: "/api/gradio/encodec_decode", body: { npz_file: "voices/a.npz" } }]);
    expect(h.box.state.voices_audio).toEqual(file);
    h.box.state = { ...h.box.state, tab: "voices" };
    await h.runAction(buttonIn(card, "Run").props.onClick, { voice });
    expect(h.box.state).toMatchObject({ history_prompt: "voices/a.npz", history_prompt_semantic: "voices/a.npz", tab: "generate" });
  });

  it("a Settings toggle saves all seven choices the way the built-in page does, and Load reads them back", async () => {
    const settings = tab("settings");
    const toggle = inputIn(settings, "Toggle", "coarse_use_small");
    const h = base.run("Saved");
    h.box.state = { ...h.box.state, coarse_use_small: true, text_use_gpu: true };
    await h.runAction(toggle.props.onChange);
    expect(h.box.error).toBe("");
    expect(h.box.calls).toEqual([
      {
        url: "/api/gradio/save_config_bark",
        body: { text_use_gpu: true, text_use_small: false, coarse_use_gpu: false, coarse_use_small: true, fine_use_gpu: false, fine_use_small: false, codec_use_gpu: false },
      },
    ]);
    expect(h.box.state.settings_note).toBe("Saved");
    // the codec row has no small model
    expect(inputIn(settings, "Toggle", "codec_use_gpu")).toBeDefined();
    expect(inputIn(settings, "Toggle", "codec_use_small")).toBeUndefined();

    const loaded = base.run({ text_use_gpu: false, text_use_small: true, coarse_use_gpu: true, coarse_use_small: false, fine_use_gpu: true, fine_use_small: false, codec_use_gpu: true, load_models_on_startup: false });
    await loaded.runAction(buttonIn(settings, "Load the saved settings").props.onClick);
    expect(loaded.box.calls).toEqual([{ url: "/api/gradio/get_config_bark", body: {} }]);
    expect(loaded.box.state).toMatchObject({ text_use_small: true, coarse_use_gpu: true, fine_use_gpu: true, codec_use_gpu: true });
  });

  it("maps every function to a route of the host the Go allowlist lists", () => {
    expect(Object.fromEntries(Object.entries(base.record.ext).map(([k, v]: [string, any]) => [k, `${v.method ?? "POST"} ${v.url}`]))).toEqual({
      generate: "POST /api/gradio/bark",
      npz_list: "POST /api/gradio/reload_old_generation_dropdown",
      encodec: "POST /api/gradio/encodec_decode",
      save_voice: "POST /api/go-data/outputs-save-voice",
      voice_generate: "POST /api/gradio/bark_voice_generate",
      tokenizer_load: "POST /api/gradio/bark_voice_tokenizer_load",
      get_config: "POST /api/gradio/get_config_bark",
      save_config: "POST /api/gradio/save_config_bark",
      voices: "GET /api/go-data/bark-voices",
    });
  });
});
