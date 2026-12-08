// LFM3-Audio: text to speech with the 38 built-in voices, and speech to text. Speech-to-speech is not run.
import React from "react";
import {
  Chips,
  GenerateBar,
  LanguagePicker,
  MoreOptions,
  OptionSlider,
  OptionToggle,
  OutputPanel,
  Panel,
  Presets,
  SeedField,
  Studio,
  Takes,
  TextPanel,
  VoicePicker,
} from "../kit";
import { Hide, LongText, Note, splitVoice } from "../shared/preset";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const describe = (id: string) => {
  const { base, gender } = splitVoice(id);
  return { label: gender === "♀" ? "♀ Female" : "♂ Male", group: base };
};

/** Options of its speech recognition and speech-to-speech tasks, streaming, and `language` (a voice is always sent). */
const NOT_FOR_SPEECH = [
  "language",
  "audio_chunk_mode",
  "audio_chunk_duration_sec",
  "max_audio_tail_frames",
  "text_temperature",
  "text_top_k",
  "return_codes",
  "chat",
  "enable_thinking",
  "stream_frames_per_event",
];

const TRY = [
  { label: "English", voice: "american_english_female", text: "The ferry leaves at a quarter past eight, so we still have time for coffee." },
  { label: "British", voice: "british_english_male", text: "Mind the gap between the train and the platform, and have a lovely afternoon." },
  { label: "Deutsch", voice: "german_female", text: "Guten Morgen! Heute wird es sonnig, am Nachmittag ziehen ein paar Wolken auf." },
  { label: "Français", voice: "french_male", text: "Bonjour et bienvenue. La visite commence dans quelques minutes." },
  { label: "Español", voice: "spanish_female", text: "Buenas tardes. El próximo tren sale dentro de diez minutos." },
  { label: "Italiano", voice: "italian_male", text: "Ciao! Stasera ceniamo in terrazza, se non comincia a piovere." },
  { label: "Português", voice: "portuguese_female", text: "Bom dia! A reunião começa às nove, na sala ao fundo do corredor." },
  { label: "日本語", voice: "japanese_female", text: "こんにちは。今日はとてもいい天気ですね。" },
  { label: "한국어", voice: "korean_male", text: "안녕하세요. 오늘도 좋은 하루 보내세요." },
  { label: "中文", voice: "chinese_female", text: "你好，欢迎使用语音合成。今天天气很好。" },
];

const Speak = ({ run }: { run: Run }) => (
  <Studio
    left={
      <>
        <TextPanel run={run} description="What it should say. Pick a voice of the same language." rows={7} />
        <Panel title="Try a language" description="Sets a sample sentence and a matching voice.">
          <Chips
            items={TRY.map((t) => ({ label: t.label, value: t.voice, title: t.text }))}
            active={TRY.find((t) => t.voice === run.voice && t.text === run.text)?.voice}
            onPick={(voice) => {
              run.setVoice(voice);
              run.setText(TRY.find((t) => t.voice === voice)!.text);
            }}
          />
        </Panel>
        <VoicePicker run={run} describe={describe} description="38 voices: a female and a male one per language." />
        <Note>LFM3-Audio also transcribes (the Transcribe tab). Its spoken conversations are not run by this app.</Note>
      </>
    }
    right={
      <>
        <Hide names={NOT_FOR_SPEECH} />
        <Panel title="Delivery" description="How the audio is sampled. The defaults are the model's recommended ones.">
          <Presets
            run={run}
            presets={[
              { label: "Recommended", values: { temperature: undefined, top_k: undefined } },
              { label: "Steadier", values: { temperature: "0.7", top_k: "64" } },
              { label: "Livelier", values: { temperature: "1.2", top_k: undefined } },
            ]}
          />
          <OptionSlider run={run} name="temperature" label="Temperature" min={0} max={2} />
          <OptionSlider run={run} name="top_k" label="Top K" min={0} max={512} step={1} hint="0 keeps every code." />
          <OptionSlider
            run={run}
            name="repetition_penalty"
            label="Repetition penalty"
            min={0.5}
            max={2}
            hint="1 turns it off."
          />
          <OptionSlider
            run={run}
            name="max_tokens"
            label="Audio frames per chunk"
            min={64}
            max={2048}
            step={16}
            hint="80 ms each; 512 (about 41 s) by default."
          />
          <SeedField run={run} />
        </Panel>
        <LongText run={run} maxChunk={600} />
        <MoreOptions run={run} />
        <GenerateBar run={run} />
        <OutputPanel run={run} />
      </>
    }
    below={<Takes run={run} />}
  />
);

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    more={false}
    note="Text only: no word times or speakers."
    settings={
      <>
        <Panel title="Language" description="Pick the spoken language, or leave it to the model.">
          <LanguagePicker run={run} label="Spoken language" />
        </Panel>
        <Panel title="Reply" description="Off writes down what is said.">
          <OptionToggle run={run} name="chat" label="Answer instead of transcribing" hint="The model replies to what it hears, in text." />
          <OptionToggle run={run} name="enable_thinking" label="Think first (answers only)" />
          <OptionSlider run={run} name="text_temperature" label="Text temperature" min={0} max={2} hint="0 picks the most likely word." />
          <OptionSlider run={run} name="max_tokens" label="Longest text per piece (tokens)" min={64} max={4096} step={16} />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "18 spoken languages, or automatic.",
          "Pieces up to 300 seconds are heard whole by default.",
          "Experimental upstream, with a conditional commercial licence. Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "LFM3-Audio 2B",
  tagline: "Liquid AI's speech model with a female and a male voice in 19 languages and accents.",
  group: "preset",
  sample: "The ferry leaves at a quarter past eight, so we still have time for coffee.",
  views: [
    { id: "speak", label: "Speak", View: Speak },
    { id: "transcribe", label: "Transcribe", kind: "transcribe", View: Transcribe },
  ],
};

export default ui;
