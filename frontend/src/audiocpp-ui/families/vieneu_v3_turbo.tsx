// VieNeu-TTS v3 Turbo. Two limits of this build shape the page: the text is read as SEA-G2P phonemes (the platform
// gives no g2p library or dictionary), and the voice needs a 192-number speaker embedding made elsewhere.
import React from "react";
import { OptionSlider, OptionText, OptionToggle, useClaim } from "../kit";
import { CloneStudio, LongTextPanel, OptionPanel, SamplingPanel } from "../shared/clone";
import type { Run } from "../useRun";
import type { FamilyUi } from "../types";

/** "Xin chào thế giới. Đây là bản thử nghiệm." as the upstream doc phonemizes it. */
const HELLO = "sˈin tʃˈaː2w tˈeɜ zˈəːɜj. ɗˈəɪ lˌaː2 bˈaː4n tˈy4 ŋˈiɛ6m.";

const EMBEDDING_SIZE = 192;

const textOf = (run: Run, name: string) => {
  const v = run.values[name];
  return typeof v === "string" ? v.trim() : "";
};

const Notice = () => (
  <div className="rounded-md border border-amber-300 p-3 text-sm text-amber-700">
    <p>
      <strong>Write phonemes, not ordinary text.</strong> This build has no sea-g2p library or dictionary, so what you
      type is read as a SEA-G2P phoneme string. Make one with the Python package <code>vieneu</code> (
      <code>phonemize_text_with_emotions</code>).
    </p>
    <p className="mt-2">
      <strong>A clip alone will not sound like the speaker.</strong> The voice also needs a {EMBEDDING_SIZE}-number
      speaker embedding, made with the Python package (<code>extract_speaker_emb</code>).
    </p>
  </div>
);

const Speak = ({ run }: { run: Run }) => {
  // It returns reference codes instead of audio, which the platform cannot hand back.
  useClaim("encode_reference_only");
  const embedding = textOf(run, "speaker_embedding");
  const count = embedding.split(/[\s,]+/).filter(Boolean).length;
  const blockers = [...run.blockers];
  if (!run.reference && !embedding && !textOf(run, "reference_codes"))
    blockers.push("give a voice: a reference clip or a speaker embedding");
  if (embedding && count !== EMBEDDING_SIZE)
    blockers.push(`the speaker embedding needs ${EMBEDDING_SIZE} numbers (it has ${count})`);
  const gated: Run = { ...run, blockers };

  return (
    <div className="flex w-full flex-col gap-4">
      <Notice />
      <CloneStudio
        run={gated}
        text={{
          title: "Phonemes",
          description: "A SEA-G2P phoneme string for Vietnamese or English.",
          placeholder: HELLO,
          examples: [{ label: "Xin chào thế giới", text: HELLO }],
        }}
        referenceHint="3 to 5 seconds of clean speech is enough; at most the first 8 seconds are used. The clip is not saved."
        extra={
          <OptionPanel
            run={run}
            names={["speaker_embedding", "reference_codes"]}
            title="Speaker embedding"
            description="With a clip it makes the voice match. Alone it also works, with a weaker likeness."
          >
            <OptionText
              run={run}
              name="speaker_embedding"
              label="Embedding"
              rows={4}
              placeholder="0.0123, -0.0456, ..."
              hint={`${count} of ${EMBEDDING_SIZE} numbers, separated by commas.`}
            />
            <OptionToggle run={run} name="x_vector_only_mode" label="Use the embedding only (ignore the clip)" />
            <details>
              <summary className="cursor-pointer text-sm font-medium">Pre-encoded reference codes</summary>
              <div className="mt-2">
                <OptionText
                  run={run}
                  name="reference_codes"
                  label="Reference codes"
                  rows={4}
                  hint="Instead of a clip: the codes of a voice, 16 integers per frame."
                />
              </div>
            </details>
          </OptionPanel>
        }
        controls={
          <>
            <SamplingPanel run={run} />
            <OptionPanel
              run={run}
              names={["max_tokens", "auto_frame_cap", "babble_retries"]}
              title="Length guards"
              description="What stops a chunk that keeps talking."
            >
              <OptionSlider run={run} name="max_tokens" label="Max frames per chunk (80 ms each)" min={25} max={900} />
              <OptionToggle run={run} name="auto_frame_cap" label="Cap by the chunk's length" />
              <OptionSlider run={run} name="babble_retries" label="Retries for short chunks" min={0} max={5} />
              <OptionSlider run={run} name="text_chunk_min_size" label="Join chunks shorter than" min={0} max={100} />
            </OptionPanel>
            <LongTextPanel run={run} />
          </>
        }
      />
    </div>
  );
};

const ui: FamilyUi = {
  title: "VieNeu-TTS v3 Turbo",
  tagline: "On-device Vietnamese and English speech at 48 kHz with voice cloning. Takes phonemes in this build.",
  group: "clone",
  sample: HELLO,
  views: [{ id: "clone", label: "Clone", View: Speak }],
};

export default ui;
