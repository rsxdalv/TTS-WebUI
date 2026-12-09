// Plays a patch with Tone.js (MIT): live keys and offline renders.
import * as Tone from "tone";
import { finishPcm, type Pcm, type Score } from "./notes";
import type { Patch } from "./tonePatch";

const RATE = 44100;
const TAIL_SECONDS = 5;

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** The voice and its effects, wired to the output of the current Tone context. */
const build = async (patch: Patch) => {
  const classes = Tone as unknown as Record<string, new (options?: unknown) => any>;
  const synth = new Tone.PolySynth(classes[patch.voice] as any, patch.options as any);
  synth.maxPolyphony = 64;
  synth.volume.value = patch.volume;
  const effects = patch.effects.map(({ type, options }) => {
    const effect = new classes[type](options);
    effect.start?.(); // Chorus, Tremolo and AutoFilter have an oscillator to start
    return effect;
  });
  synth.chain(...effects, Tone.getDestination());
  await Promise.all(effects.map((effect) => effect.ready)); // Reverb makes its impulse first
  return {
    synth,
    dispose: () => {
      synth.dispose();
      effects.forEach((effect) => effect.dispose());
    },
  };
};

export const renderTone = async (patch: Patch, score: Score): Promise<Pcm> => {
  const audio = await Tone.Offline(
    async () => {
      const { synth } = await build(patch);
      for (const note of score.notes)
        synth.triggerAttackRelease(hertz(note.midi), note.length * 0.97, note.start);
    },
    score.duration + TAIL_SECONDS,
    2,
    RATE
  );
  return finishPcm({ rate: audio.sampleRate, channels: [audio.getChannelData(0), audio.getChannelData(1)] });
};

export type LiveTone = { down: (midi: number) => void; up: (midi: number) => void; close: () => void };

export const openLiveTone = async (patch: Patch): Promise<LiveTone> => {
  await Tone.start();
  const { synth, dispose } = await build(patch);
  return {
    down: (midi) => synth.triggerAttack(hertz(midi)),
    up: (midi) => synth.triggerRelease(hertz(midi)),
    close: dispose,
  };
};
