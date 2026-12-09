// VibeVoice ASR Streaming: transcripts that say who spoke when. The app gives it whole recordings, not a live stream.
import React from "react";
import { LanguagePicker, OptionText, Panel } from "../kit";
import { About, Chunking, TranscribeStudio } from "../shared/stt";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

const Transcribe = ({ run }: { run: Run }) => (
  <TranscribeStudio
    run={run}
    inputTitle="Conversation to transcribe"
    note="Speakers and times show in the Timed tab when the model marks them. It transcribes a finished recording, not live."
    settings={
      <>
        <Panel title="About the recording" description="Both are optional.">
          <LanguagePicker run={run} label="Language spoken" />
          <OptionText
            run={run}
            name="context"
            label="Context"
            rows={3}
            placeholder="Names, terms or the topic, e.g. A project meeting between Priya and Tomas about the Atlas release."
            hint="Helps with spellings the model could not guess from the sound."
          />
        </Panel>
        <Chunking run={run} />
      </>
    }
    extra={
      <About
        points={[
          "Made for conversations: meetings, interviews, podcasts with more than one voice.",
          "Although the model can stream, this app sends the whole recording and shows the result when it is done.",
          "Large: about 9.4 GB to download, and it needs memory to match. Expect it to be slow on the CPU build.",
          "Smoke-tested only: one short English clip on a Linux CPU.",
        ]}
      />
    }
  />
);

const ui: FamilyUi = {
  title: "VibeVoice ASR Streaming",
  tagline: "Who said what, in 10 languages, from a whole recording. 9.4 GB.",
  group: "stt",
  views: [{ id: "transcribe", label: "Transcribe", View: Transcribe }],
};

export default ui;
