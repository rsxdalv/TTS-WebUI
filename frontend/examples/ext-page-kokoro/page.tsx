/** @jsxImportSource @tts-webui/ui-json */
// Ejected from the tts_webui_extension.kokoro engine's /config (Gradio 5.49.1) by frontend/scripts/zero-gradio/eject-page.mjs. It is yours now: edit
// the layout, the labels and the classes freely, then build it with the app's compiler
// (node packages/ui-json/bin/ui-json.mjs page.tsx --trust untrusted) and ship it as the extension's Bundled page.
// The buttons call functions of logic.js; logic.js calls the engine (extension.json lists what it may call).
import { Accordion, AudioOutput, Button, EnginePage, History, Markdown, Select, Slider, TextArea, TextInput, Toggle } from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id="kokoro-tts"
    title="Kokoro"
    history="kokoro-tts"
    output="generated_audio"
    state={{"text_to_generate":"","voice":"af_heart","hardware":"true","speed":1,"model":"hexgrad/Kokoro-82M","seed":"-1","randomize_seed":true,"generated_audio":null,"output_tokens":"","unidic_download_status":""}}
  >
    <div className="flex w-full max-w-5xl flex-col gap-4 p-4">
      <Markdown value={"# Kokoro TTS\n            \nFor certain tasks, might require espeak-ng: `sudo apt-get install espeak-ng` or `brew install espeak-ng` or `pacman -S espeak-ng`, more instructions:\n            \n[Installation instructions](https://github.com/espeak-ng/espeak-ng/blob/master/docs/guide.md#installation)\n\nFor Japanese, use download"} />
      <div className="flex flex-row flex-wrap items-start gap-3 [&>*]:min-w-[8rem] [&>*]:flex-1">
        <div className="flex min-w-[16rem] flex-1 flex-col gap-3">
          <TextArea bind="text_to_generate" label="Text to generate" info="Arbitrarily many characters supported" rows={3} />
          <Button onClick={{call: "logic:generate", args: {"seed":"seed","randomize_seed":"randomize_seed","text_to_generate":"text_to_generate","voice":"voice","speed":"speed","hardware":"hardware","model":"model"}, then: [{ call: "host:history.add" }]}} disabled="$logic.working == true">Generate</Button>
          <div className="flex flex-row flex-wrap items-start gap-3 [&>*]:min-w-[8rem] [&>*]:flex-1">
            <Select bind="voice" label="Voice" info="Quality and availability vary by language" options={[{"value":"af_heart","label":"🇺🇸 🚺 Heart ❤️"},{"value":"af_bella","label":"🇺🇸 🚺 Bella 🔥"},{"value":"af_nicole","label":"🇺🇸 🚺 Nicole 🎧"},{"value":"af_aoede","label":"🇺🇸 🚺 Aoede"},{"value":"af_kore","label":"🇺🇸 🚺 Kore"},{"value":"af_sarah","label":"🇺🇸 🚺 Sarah"},{"value":"af_nova","label":"🇺🇸 🚺 Nova"},{"value":"af_sky","label":"🇺🇸 🚺 Sky"},{"value":"af_alloy","label":"🇺🇸 🚺 Alloy"},{"value":"af_jessica","label":"🇺🇸 🚺 Jessica"},{"value":"af_river","label":"🇺🇸 🚺 River"},{"value":"am_michael","label":"🇺🇸 🚹 Michael"},{"value":"am_fenrir","label":"🇺🇸 🚹 Fenrir"},{"value":"am_puck","label":"🇺🇸 🚹 Puck"},{"value":"am_echo","label":"🇺🇸 🚹 Echo"},{"value":"am_eric","label":"🇺🇸 🚹 Eric"},{"value":"am_liam","label":"🇺🇸 🚹 Liam"},{"value":"am_onyx","label":"🇺🇸 🚹 Onyx"},{"value":"am_santa","label":"🇺🇸 🚹 Santa"},{"value":"am_adam","label":"🇺🇸 🚹 Adam"},{"value":"bf_emma","label":"🇬🇧 🚺 Emma"},{"value":"bf_isabella","label":"🇬🇧 🚺 Isabella"},{"value":"bf_alice","label":"🇬🇧 🚺 Alice"},{"value":"bf_lily","label":"🇬🇧 🚺 Lily"},{"value":"bm_george","label":"🇬🇧 🚹 George"},{"value":"bm_fable","label":"🇬🇧 🚹 Fable"},{"value":"bm_daniel","label":"🇬🇧 🚹 Daniel"},{"value":"ef_dora","label":"🇪🇸 🚺 Dora"},{"value":"em_alex","label":"🇪🇸 🚹 Alex"},{"value":"em_santa","label":"🇪🇸 🚹 Santa"},{"value":"ff_siwis","label":"🇫🇷 🚺 Siwis"},{"value":"hf_alpha","label":"🇮🇳 🚺 Alpha"},{"value":"hf_beta","label":"🇮🇳 🚺 Beta"},{"value":"hm_omega","label":"🇮🇳 🚹 Omega"},{"value":"hm_psi","label":"🇮🇳 🚹 Psi"},{"value":"if_sara","label":"🇮🇹 🚺 Sara"},{"value":"im_nicola","label":"🇮🇹 🚹 Nicola"},{"value":"pf_dora","label":"🇧🇷 🚺 Dora"},{"value":"pm_alex","label":"🇧🇷 🚹 Alex"},{"value":"pm_santa","label":"🇧🇷 🚹 Santa"},{"value":"jf_alpha","label":"🇯🇵 🚺 Alpha"},{"value":"jf_gongitsune","label":"🇯🇵 🚺 Gongitsune"},{"value":"jf_nezumi","label":"🇯🇵 🚺 Nezumi"},{"value":"jf_tebukuro","label":"🇯🇵 🚺 Tebukuro"},{"value":"jm_kumo","label":"🇯🇵 🚹 Kumo"},{"value":"zf_xiaobei","label":"🇨🇳 🚺 Xiaobei"},{"value":"zf_xiaoni","label":"🇨🇳 🚺 Xiaoni"},{"value":"zf_xiaoxiao","label":"🇨🇳 🚺 Xiaoxiao"},{"value":"zf_xiaoyi","label":"🇨🇳 🚺 Xiaoyi"},{"value":"zm_yunjian","label":"🇨🇳 🚹 Yunjian"},{"value":"zm_yunxi","label":"🇨🇳 🚹 Yunxi"},{"value":"zm_yunxia","label":"🇨🇳 🚹 Yunxia"},{"value":"zm_yunyang","label":"🇨🇳 🚹 Yunyang"}]} />
            <Select bind="hardware" label="Hardware" info="GPU is usually faster, but has a usage quota" options={[{"value":"true","label":"ZeroGPU 🚀"},{"value":"false","label":"CPU 🐌"}]} />
          </div>
          <Slider bind="speed" label="Speed" min={0.5} max={2} step={0.1} decimals={1} />
          <Select bind="model" label="Model" info="Select the Kokoro model to use" options={[{"value":"hexgrad/Kokoro-82M","label":"Kokoro-82M"},{"value":"hexgrad/Kokoro-82M-v1.1-zh","label":"Kokoro-82M-v1.1-zh"}]} />
          <div className="flex flex-row flex-wrap items-start gap-3 [&>*]:min-w-[8rem] [&>*]:flex-1">
            <Accordion title="Seed" open={true}>
              <div className="flex flex-col gap-3 rounded-md border p-3">
                <div className="flex flex-row flex-wrap items-start gap-3 [&>*]:min-w-[8rem] [&>*]:flex-1">
                  <TextInput bind="seed" />
                  <Toggle bind="randomize_seed" label="Randomize seed" />
                </div>
              </div>
            </Accordion>
          </div>
          <div className="flex flex-row flex-wrap items-start gap-3 [&>*]:min-w-[8rem] [&>*]:flex-1">
            <Button variant="destructive" onClick={{call: "logic:unload_model", args: {}}} disabled="$logic.working == true">Unload Model</Button>
          </div>
        </div>
        <div className="flex min-w-[16rem] flex-1 flex-col gap-3">
          <AudioOutput label="Generated Audio" value="generated_audio" />
          <Accordion title="Output Tokens" open={true}>
            <TextInput bind="output_tokens" info="Tokens used to generate the audio, up to 510 context length." disabled="true" />
            <Button variant="secondary" onClick={{call: "logic:tokenize", args: {"text_to_generate":"text_to_generate","voice":"voice"}}} disabled="$logic.working == true">Tokenize</Button>
            <Markdown value={"💡 Customize pronunciation with Markdown link syntax and /slashes/ like `[Kokoro](/kˈOkəɹO/)`\n\n💬 To adjust intonation, try punctuation `;:,.!?—…\"()\"\"` or stress `ˈ` and `ˌ`\n\n⬇️ Lower stress `[1 level](-1)` or `[2 levels](-2)`\n\n⬆️ Raise stress 1 level `[or](+2)` 2 levels (only works on less stressed, usually short words)"} />
          </Accordion>
          <Accordion title="Download UniDic Dictionary">
            <Button variant="secondary" onClick={{call: "logic:download_unidic_dictionary", args: {}}} disabled="$logic.working == true">Download UniDic Dictionary (Required)</Button>
            <TextInput bind="unidic_download_status" label="UniDic Download Status" disabled="true" />
          </Accordion>
        </div>
      </div>
      <History />
    </div>
  </EnginePage>
);
