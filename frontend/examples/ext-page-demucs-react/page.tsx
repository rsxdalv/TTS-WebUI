/** @jsxImportSource @tts-webui/ui-json */
// The built-in Demucs page (src/pages/audio-conversion/demucs.tsx, tabs/DemucsParams.tsx) written in the page format: an audio
// input and one button, drawn by the host's renderer. No logic.js and no sandbox. The page calls the host's /api/gradio/demucs_stems,
// which is the built-in page's /api/gradio/demucs with the engine's four files named drums, bass, other and vocals, so a split adds
// four history items {audio, typeName}, the same the built-in page files, in the same order.
// Gap in the page format: there is no tag that draws several outputs at once. The built-in page shows the four newest stems side by side;
// here <AudioOutput> shows the newest (drums) and <History> lists the other stems, each labelled by its `typeName`.
// Build and install: node examples/install-page.mjs demucs-react   (or --out DIR for the Extension installer)
import { AudioOutput, Button, EnginePage, FileInput, History } from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id="demucs-tts"
    title="Demucs"
    history="demucs-tts"
    state={{
      audio: { __type: "local_cache_file", path: "https://www.mfiles.co.uk/mp3-downloads/gs-cd-track2.mp3" },
    }}
  >
    <div className="flex w-full flex-col gap-4 p-4">
      <div className="flex w-full gap-4">
        <div className="flex w-96 flex-col gap-y-2">
          <FileInput bind="audio" label="Audio" />
          <Button disabled="!audio" onClick={[{ call: "ext:generate" }, { call: "host:history.add" }]}>
            Split with Demucs
          </Button>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-y-2">
          <AudioOutput label="Demucs output (newest stem first)" />
        </div>
      </div>
      <History filter={["sendToDemucs"]} labelKey="typeName" />
    </div>
  </EnginePage>
);
