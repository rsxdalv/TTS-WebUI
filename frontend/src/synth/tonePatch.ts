// The Tone.js patch format of the Synth page: plain JSON, so a person or an AI can write it.
// This file has no audio code; toneEngine.ts plays a parsed patch.

export const VOICES = ["Synth", "FMSynth", "AMSynth", "MonoSynth", "DuoSynth", "MembraneSynth", "MetalSynth"] as const;
export const EFFECTS = [
  "Reverb", "FeedbackDelay", "PingPongDelay", "Chorus", "Phaser", "Tremolo", "Vibrato",
  "Distortion", "BitCrusher", "Filter", "AutoFilter", "Compressor",
] as const;

export type Patch = {
  voice: (typeof VOICES)[number];
  options: Record<string, unknown>;
  effects: { type: (typeof EFFECTS)[number]; options: Record<string, unknown> }[];
  volume: number;
};

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export const parsePatch = (text: string): Patch => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`The patch is not valid JSON: ${(error as Error).message}`);
  }
  if (!isObject(raw)) throw new Error("The patch is a JSON object.");
  const { voice = "Synth", options = {}, effects = [], volume = -8 } = raw;
  if (!VOICES.includes(voice as Patch["voice"])) throw new Error(`"voice" is one of: ${VOICES.join(", ")}.`);
  if (!isObject(options)) throw new Error(`"options" is an object.`);
  if (!Array.isArray(effects) || effects.length > 8) throw new Error(`"effects" is a list of at most 8.`);
  if (typeof volume !== "number" || !(volume >= -60 && volume <= 6)) throw new Error(`"volume" is -60 to 6 dB.`);
  return {
    voice: voice as Patch["voice"],
    options,
    volume,
    effects: effects.map((effect) => {
      if (!isObject(effect) || !EFFECTS.includes(effect.type as never))
        throw new Error(`An effect is {"type","options"}; "type" is one of: ${EFFECTS.join(", ")}.`);
      return { type: effect.type as Patch["effects"][number]["type"], options: isObject(effect.options) ? effect.options : {} };
    }),
  };
};

const patch = (p: Partial<Patch>) => JSON.stringify(p, null, 2);

export const PATCHES: Record<string, string> = {
  "Soft lead": patch({
    voice: "Synth",
    options: { oscillator: { type: "triangle" }, envelope: { attack: 0.02, decay: 0.1, sustain: 0.6, release: 0.4 } },
    effects: [{ type: "Reverb", options: { decay: 2, wet: 0.25 } }],
  }),
  "FM bell": patch({
    voice: "FMSynth",
    options: { harmonicity: 3.01, modulationIndex: 14, envelope: { attack: 0.001, decay: 1.2, sustain: 0, release: 1.2 },
      modulationEnvelope: { attack: 0.001, decay: 0.6, sustain: 0, release: 0.6 } },
    effects: [{ type: "Reverb", options: { decay: 3, wet: 0.35 } }],
    volume: 0,
  }),
  "Acid bass": patch({
    voice: "MonoSynth",
    options: { oscillator: { type: "sawtooth" }, filter: { Q: 8, type: "lowpass" },
      envelope: { attack: 0.005, decay: 0.2, sustain: 0.4, release: 0.2 },
      filterEnvelope: { attack: 0.01, decay: 0.15, sustain: 0.2, release: 0.2, baseFrequency: 80, octaves: 4 } },
    effects: [{ type: "Distortion", options: { distortion: 0.3, wet: 0.4 } }],
  }),
  "Warm pad": patch({
    voice: "AMSynth",
    options: { harmonicity: 1.5, envelope: { attack: 0.6, decay: 0.3, sustain: 0.8, release: 1.5 } },
    effects: [{ type: "Chorus", options: { frequency: 0.8, depth: 0.7 } }, { type: "Reverb", options: { decay: 4, wet: 0.4 } }],
    volume: 0,
  }),
  "8-bit": patch({
    voice: "Synth",
    options: { oscillator: { type: "square" }, envelope: { attack: 0.001, decay: 0.05, sustain: 0.5, release: 0.05 } },
    effects: [{ type: "BitCrusher", options: { bits: 4 } }],
    volume: -14,
  }),
  "Kick drum": patch({
    voice: "MembraneSynth",
    options: { pitchDecay: 0.05, octaves: 6, envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.2 } },
    volume: -4,
  }),
};

/** What to paste to an AI so that its answer works in the patch box. */
export const PATCH_PROMPT = `Write a synthesizer patch for Tone.js 15 as JSON only, in this shape:
{"voice": one of ${VOICES.join("|")},
 "options": the constructor options of that Tone.js class,
 "effects": [{"type": one of ${EFFECTS.join("|")}, "options": its constructor options}],
 "volume": decibels, -60 to 6}
The sound I want: `;
