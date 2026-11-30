/** @jsxImportSource @tts-webui/ui-json */
// A UI-only extension page for audio.cpp: no backend of its own, no Python, no Gradio. It is this file, logic.js and the
// record in extension.json, which maps its three functions to the host's audio.cpp routes. The page asks the logic for
// its menus (the installed models and their voices) and for the clip; what it may reach is what the record says, shown to
// the user when it is installed. Build and install: node examples/install-page.mjs audiocpp   (npm run example:audiocpp)
import { AudioOutput, Button, Card, EnginePage, History, Select, Show, Text, TextArea } from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id="audiocpp-tts"
    title="audio.cpp text to speech"
    history="audiocpp-tts"
    output="audio"
    state={{ model: "", voice: "", text: "Hello from audio.cpp.", audio: null, info: "" }}
  >
    <div className="flex w-full max-w-2xl flex-col gap-4 p-4">
      <h1 className="text-xl font-bold">audio.cpp text to speech</h1>

      <Show when="$logic.detail">
        <p className="rounded-md border p-3 text-sm">
          {"{{$logic.detail}}"}
        </p>
      </Show>

      <Card title="Voice">
        <Select bind="model" label="Model" options="$logic.models ?? []" onChange={{ call: "logic:pick", args: { model: "model" } }} />
        <Show when="model != ''">
          <Select bind="voice" label="Voice" options="$logic.voicesByModel[model] ?? []" />
        </Show>
        <TextArea bind="text" label="Text" rows={5} />
      </Card>

      <div className="flex gap-2">
        <Button
          onClick={{
            call: "logic:generate",
            args: { model: "model", voice: "voice", text: "text" },
            then: [{ call: "host:history.add" }],
          }}
          disabled="model == '' || len(trim(text)) == 0 || $logic.working == true"
        >
          Generate
        </Button>
        <Button variant="secondary" onClick={{ call: "logic:cancel" }} disabled="$logic.working != true">
          Cancel
        </Button>
      </div>

      <Show when="$logic.working == true">
        <Text value="'Generating. The first clip starts the audio.cpp server and loads the model, which can take a while.'" className="text-xs text-muted-foreground" />
      </Show>
      <Text value="info" className="text-xs text-muted-foreground" />
      <AudioOutput label="Output" />
      <History />
    </div>
  </EnginePage>
);
