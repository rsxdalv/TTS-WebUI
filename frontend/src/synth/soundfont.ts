// SoundFont instruments with SpessaSynth (Apache-2.0): live keys and offline renders.
import { WorkletSynthesizer } from "spessasynth_lib";
import { BasicMIDI, MIDIBuilder, SoundBankLoader } from "spessasynth_core";
import processorUrl from "spessasynth_lib/dist/spessasynth_processor.min.js?url";
import { finishPcm, MAX_SECONDS, type Pcm, type Score } from "./notes";

export type Preset = { id: string; name: string; program: number; bankMSB: number; bankLSB: number; isDrum: boolean };

const RATE = 44100;
const TAIL_SECONDS = 4;
const TICKS = 480; // per beat; at 60 BPM a beat is a second

export const listPresets = (bank: ArrayBuffer): Preset[] =>
  SoundBankLoader.fromArrayBuffer(bank.slice(0))
    .presets.map((p) => ({
      id: `${p.isDrum ? "d" : "m"}:${p.bankMSB}:${p.bankLSB}:${p.program}`,
      name: p.name,
      program: p.program,
      bankMSB: p.bankMSB,
      bankLSB: p.bankLSB,
      isDrum: p.isDrum,
    }))
    .sort((a, b) => Number(a.isDrum) - Number(b.isDrum) || a.program - b.program || a.bankMSB - b.bankMSB);

// MIDI channel 10 (index 9) is the drum channel.
const channelOf = (preset: Preset) => (preset.isDrum ? 9 : 0);

/** The typed notes as a MIDI sequence for one instrument. */
export const scoreToMidi = ({ notes }: Score, preset: Preset): BasicMIDI => {
  const midi = new MIDIBuilder({ timeDivision: TICKS, initialTempo: 60 });
  const channel = channelOf(preset);
  midi.controllerChange(0, 0, channel, 0, preset.bankMSB);
  midi.controllerChange(0, 0, channel, 32, preset.bankLSB);
  midi.programChange(0, 0, channel, preset.program);
  const events = notes.flatMap((n) => [
    { tick: Math.round(n.start * TICKS), on: true, midi: n.midi },
    // a hair short, so that the same note twice in a row sounds twice
    { tick: Math.round((n.start + n.length) * TICKS) - 4, on: false, midi: n.midi },
  ]);
  events.sort((a, b) => a.tick - b.tick || Number(a.on) - Number(b.on));
  for (const e of events)
    if (e.on) midi.noteOn(e.tick, 0, channel, e.midi, 100);
    else midi.noteOff(e.tick, 0, channel, e.midi);
  midi.flush();
  // A plain copy: the builder holds a TextEncoder, which cannot be sent to the audio thread.
  return BasicMIDI.copyFrom(midi);
};

export const readMidiFile = async (file: File): Promise<BasicMIDI> => {
  const midi = BasicMIDI.fromArrayBuffer(await file.arrayBuffer(), file.name);
  if (midi.duration > MAX_SECONDS) throw new Error(`A MIDI file is at most ${MAX_SECONDS / 60} minutes.`);
  return midi;
};

export const renderSoundfont = async (bank: ArrayBuffer, midi: BasicMIDI): Promise<Pcm> => {
  const context = new OfflineAudioContext(2, Math.ceil(RATE * (midi.duration + TAIL_SECONDS)), RATE);
  await context.audioWorklet.addModule(processorUrl);
  const synth = new WorkletSynthesizer(context);
  synth.connect(context.destination);
  // This must be the first message to the synthesizer (SpessaSynth's rule for offline contexts).
  await synth.startOfflineRender({
    midiSequence: midi,
    loopCount: 0,
    soundBankList: [{ bankOffset: 0, soundBankBuffer: bank.slice(0) }],
  });
  const audio = await context.startRendering();
  // SoundFont renders come out far below full scale, so they are turned up.
  return finishPcm({ rate: audio.sampleRate, channels: [audio.getChannelData(0), audio.getChannelData(1)] }, true);
};

export type LiveSoundfont = {
  down: (midi: number, preset: Preset) => void;
  up: (midi: number, preset: Preset) => void;
  close: () => void;
};

export const openLiveSoundfont = async (bank: ArrayBuffer): Promise<LiveSoundfont> => {
  const context = new AudioContext();
  await context.resume();
  await context.audioWorklet.addModule(processorUrl);
  const synth = new WorkletSynthesizer(context);
  const louder = context.createGain(); // single notes are very quiet as they come
  louder.gain.value = 4;
  louder.connect(context.destination);
  synth.connect(louder);
  await synth.soundBankManager.addSoundBank(bank.slice(0), "main");
  await synth.isReady;
  return {
    down: (midi, preset) => {
      const channel = channelOf(preset);
      synth.controllerChange(channel, 0, preset.bankMSB);
      synth.controllerChange(channel, 32, preset.bankLSB);
      synth.programChange(channel, preset.program);
      synth.noteOn(channel, midi, 100);
    },
    up: (midi, preset) => synth.noteOff(channelOf(preset), midi),
    close: () => {
      synth.destroy();
      void context.close();
    },
  };
};
