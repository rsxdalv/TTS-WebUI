/** @jsxImportSource @tts-webui/ui-json */
// The two built-in Vocos pages (src/pages/audio-conversion/vocos_wav.tsx and src/pages/text-to-speech/bark/vocos_npz.tsx)
// as ONE extension page with two tabs: a package has one ui/ folder, so one Bundled page (tts_webui_extension.vocos).
// No logic.js and no sandbox: the buttons call the host's own one-call routes (/api/gradio/vocos_wav, vocos_npz and
// encodec_decode), the ones the built-in pages and the workflow graphs use. Those routes answer a bare audio file (no
// metadata), so a result is kept in the page's own state (`wav_output` ...) and shown by its <AudioOutput value=...>, as the
// built-in pages keep it; there is no history, as in the built-in pages.
// The state names are the routes' request keys: audio and bandwidth (the wav tab), npz_file (the NPZ tab).
// Build and install: node examples/install-page.mjs vocos-react   (or --out DIR for the Extension installer)
import { AudioOutput, Button, EnginePage, FileInput, Radio, Tab, Tabs } from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id="vocos-tts"
    title="Vocos"
    history="vocos-tts"
    state={{
      // wav tab (the built-in page's defaults)
      audio: { __type: "local_cache_file", path: "https://www.mfiles.co.uk/mp3-downloads/gs-cd-track2.mp3" },
      bandwidth: "1.5",
      // NPZ tab
      npz_file: "",
      // results of the three buttons: a bare audio file each
      wav_output: null,
      npz_output: null,
      encodec_output: null,
      tab: "wav",
    }}
  >
    <div className="flex w-full flex-col gap-y-2 p-4">
      <Tabs bind="tab">
        <Tab id="wav" label="Wav">
          <div className="flex gap-x-4">
            <div className="flex w-1/2 shrink-0 flex-col gap-y-2">
              <FileInput bind="audio" label="Audio" />
              <Radio
                bind="bandwidth"
                label="Bandwith in kbps"
                options={[
                  { value: "1.5", label: "1.5" },
                  { value: "3.0", label: "3.0" },
                  { value: "6.0", label: "6.0" },
                  { value: "12.0", label: "12.0" },
                ]}
              />
              <Button
                onClick={[
                  { call: "ext:generate", args: { audio: "audio", bandwidth: "bandwidth" } },
                  { call: "host:state.patch", args: { wav_output: "result" } },
                ]}
              >
                Restore with Vocos
              </Button>
            </div>
            <div className="flex w-1/2 flex-col gap-y-4">
              <AudioOutput value="wav_output" label="Vocos Output" />
            </div>
          </div>
        </Tab>
        <Tab id="npz" label="NPZ (Bark)">
          <div className="flex gap-x-4">
            <div className="flex w-1/2 flex-col gap-y-2">
              <FileInput bind="npz_file" label="Input NPZ" accept=".npz" />
              <div className="grid grid-cols-2 gap-x-2">
                <Button
                  disabled="!npz_file"
                  onClick={[
                    { call: "ext:encodec", args: { npz_file: "npz_file" } },
                    { call: "host:state.patch", args: { encodec_output: "result" } },
                  ]}
                >
                  Decode with Encodec
                </Button>
                <Button
                  disabled="!npz_file"
                  onClick={[
                    { call: "ext:npz", args: { npz_file: "npz_file" } },
                    { call: "host:state.patch", args: { npz_output: "result" } },
                  ]}
                >
                  Restore with Vocos
                </Button>
              </div>
            </div>
            <div className="flex w-1/2 flex-col gap-y-4">
              <AudioOutput value="npz_output" label="Vocos Output" />
              <AudioOutput value="encodec_output" label="Encodec Output" />
            </div>
          </div>
        </Tab>
      </Tabs>
    </div>
  </EnginePage>
);
