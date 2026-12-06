/** @jsxImportSource @tts-webui/ui-json */
// A UI-only extension: a page for an audio.cpp-backed tool, with no backend of
// its own. Everything it does goes through host capabilities, so its manifest
// lists exactly what the user is asked to allow (`calls.host` in the JSON).
// The capability names are illustrative until the host fixes its list.
import {
  AudioOutput,
  Button,
  Card,
  Data,
  EnginePage,
  For,
  Match,
  Case,
  Default,
  Select,
  Show,
  Slider,
  Text,
  TextArea,
  Toggle,
} from "@tts-webui/ui-json/components";

export default (
  <EnginePage
    id="audiocpp-tts"
    title="audio.cpp TTS"
    history="audiocpp-tts"
    output="audio"
    state={{ text: "", model: "", voice: "", speed: 1, use_gpu: true, mode: "plain", audio: null }}
  >
    <Data id="models" source="host:audiocpp.models" />
    <Data id="voices" source="host:audiocpp.voices" deps={["model"]} />

    <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <Card title="Voice">
        <Select bind="model" label="Model" options="$data.models" />
        <Show when="model != ''">
          <Select bind="voice" label="Voice" options="$data.voices" />
          <Text value="str(len($data.voices)) + ' voices'" className="text-xs text-muted-foreground" />
        </Show>
        <Match value="mode">
          <Case is="'plain'">
            <TextArea bind="text" label="Text" rows={5} />
          </Case>
          <Case is="'ssml'">
            <TextArea bind="text" label="SSML" rows={8} info="Markup is passed to the model as written." />
          </Case>
          <Default>
            <p>Pick a mode.</p>
          </Default>
        </Match>
        <Select bind="mode" label="Input" options={["plain", "ssml"]} />
      </Card>

      <Card title="Options">
        <Slider bind="speed" label="Speed ({{speed}}x)" min={0.5} max={2} step={0.05} />
        <Toggle bind="use_gpu" label="Use the GPU" />
      </Card>

      <Button
        onClick={{
          call: "host:audiocpp.generate",
          args: { model: "model", voice: "voice", text: "text", speed: "speed", gpu: "use_gpu" },
          then: [{ call: "host:history.add" }],
        }}
        disabled="model == '' || len(trim(text)) == 0"
      >
        Generate
      </Button>

      <AudioOutput label="Output" />
      <For each="$data.models" as="m" index="i">
        <p className="text-xs">{"{{i + 1}}. {{m}}"}</p>
      </For>
    </div>
  </EnginePage>
);
