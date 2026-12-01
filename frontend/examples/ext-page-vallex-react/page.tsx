/** @jsxImportSource @tts-webui/ui-json */
// The built-in VALL-E X React page (src/pages/text-to-speech/vallex.tsx, components/VallexInputs.tsx) written in the page
// format: same fields and defaults, drawn by the host's renderer. No logic.js and no sandbox: Generate is the host's own
// one-call route (/api/gradio/vall_e_x_generate), so a history item has the shape the built-in page files and "use
// parameters" keeps working (the state names are that route's metadata keys).
// The two Preview buttons call the host's tokenize and split routes, and the answer (`result`) goes into a read-only box.
// Build and install: node examples/install-page.mjs vallex-react   (or --out DIR for the Extension installer)
import {
  Accordion,
  AudioOutput,
  Button,
  EnginePage,
  History,
  HyperParameters,
  Radio,
  SeedInput,
  Separator,
  TextArea,
} from "@tts-webui/ui-json/components";

const languages = [
  { value: "Mix", label: "Mix" },
  { value: "English", label: "English" },
  { value: "中文", label: "Chinese 中文" },
  { value: "日本語", label: "Japanese 日本語" },
];

const accents = [
  { value: "no-accent", label: "No Accent" },
  { value: "English", label: "English" },
  { value: "中文", label: "Chinese 中文" },
  { value: "日本語", label: "Japanese 日本語" },
];

const modes = [
  { value: "short", label: "Short" },
  { value: "fixed-prompt", label: "Fixed Prompt" },
  { value: "sliding-window", label: "Sliding Window" },
];

export default (
  <EnginePage
    id="vall-e-x"
    title="VALL-E X"
    history="vall-e-x"
    state={{
      seed: 0,
      use_random_seed: true,
      text: "",
      prompt: "",
      language: "Mix",
      accent: "no-accent",
      mode: "short",
      // the answers of the two Preview buttons; the record keeps them out of the Generate request
      tokens: "",
      split_text: "",
    }}
  >
    <div className="flex w-full flex-col gap-y-4 p-4">
      <Accordion title="Description">
        <p>
          VALL-E X is an amazing multilingual text-to-speech (TTS) model proposed by Microsoft. While Microsoft initially publish in their research paper, they did not release any code or
          pretrained models. Recognizing the potential and value of this technology, our team took on the challenge to reproduce the results and train our own model. We are glad to share our
          trained VALL-E X model with the community, allowing everyone to experience the power next-generation TTS! 🎧
        </p>
        <Separator />
        <p>Implemention GitHub page: https://github.com/Plachtaa/VALL-E-X</p>
      </Accordion>

      <div className="flex w-full justify-center gap-x-6">
        <div className="flex w-1/2 flex-col gap-y-2">
          <TextArea bind="text" label="Text" rows={6} />
          <Button
            variant="secondary"
            onClick={[
              { call: "ext:tokenize", args: { text: "text", language: "language" } },
              { call: "host:state.patch", args: { tokens: "result.tokens" } },
            ]}
          >
            Preview Tokens
          </Button>
          <TextArea bind="tokens" rows={2} disabled="true" />
          <Button
            variant="secondary"
            onClick={[
              { call: "ext:split_text", args: { text: "text" } },
              { call: "host:state.patch", args: { split_text: "result.split_text" } },
            ]}
          >
            Preview sentences
          </Button>
          <TextArea bind="split_text" rows={2} disabled="true" />
        </div>

        <div className="flex w-1/2 flex-col gap-y-2">
          <Radio bind="language" label="Language" options={languages} />
          <Radio bind="accent" label="Accent" options={accents} />
          <Accordion title="For longer audio generation, two extension modes are available:">
            <p>
              (Default) short: This will only generate as long as the model's context length. fixed-prompt: This mode will keep using the same prompt the user has provided, and generate audio
              sentence by sentence. sliding-window: This mode will use the last sentence as the prompt for the next sentence, but has some concern on speaker maintenance.
            </p>
          </Accordion>
          <Radio bind="mode" label="Long Audio Generation Mode" options={modes} />
          <SeedInput bind="seed" randomBind="use_random_seed" />
          <Button variant="secondary" onClick="host:state.reset">
            Reset Parameters
          </Button>
        </div>
      </div>

      <div className="flex flex-row gap-2">
        <AudioOutput label="Vallex Output" />
        <HyperParameters />
      </div>

      <History filter={["sendToVallex"]} labelKey="text" />
    </div>
  </EnginePage>
);
