// The note text of the Synth page. Tokens are separated by spaces or new lines:
//   C4        one beat (C4 is middle C, MIDI 60)
//   F#3:0.5   half a beat          Bb2:4   four beats
//   C4+E4+G4:2   a chord           r:1     a rest
// A "|" may mark bars and is ignored.

export type Note = { midi: number; start: number; length: number }; // seconds
export type Score = { notes: Note[]; duration: number };

export const MAX_SECONDS = 300;

const STEPS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

export const midiOf = (name: string): number => {
  const m = /^([a-g])([#b]?)(-?\d)$/i.exec(name);
  if (!m) throw new Error(`"${name}" is not a note. Write notes like C4, F#3 or Bb2.`);
  const accidental = m[2] === "#" ? 1 : m[2] ? -1 : 0;
  const midi = (Number(m[3]) + 1) * 12 + STEPS[m[1].toLowerCase()] + accidental;
  if (midi < 0 || midi > 127) throw new Error(`"${name}" is outside the MIDI range.`);
  return midi;
};

export const parseScore = (text: string, tempo: number): Score => {
  if (!(tempo >= 20 && tempo <= 400)) throw new Error("The tempo is 20 to 400 beats a minute.");
  const beat = 60 / tempo;
  const notes: Note[] = [];
  let at = 0;
  for (const token of text.split(/[\s|]+/).filter(Boolean)) {
    const [pitches, beatsText, extra] = token.split(":");
    const beats = beatsText === undefined ? 1 : Number(beatsText);
    if (extra !== undefined || !(beats > 0 && beats <= 64)) throw new Error(`"${token}": the length is 0 to 64 beats.`);
    const length = beats * beat;
    if (!/^r$/i.test(pitches))
      for (const name of pitches.split("+")) notes.push({ midi: midiOf(name), start: at, length });
    at += length;
    if (at > MAX_SECONDS) throw new Error(`A piece is at most ${MAX_SECONDS / 60} minutes.`);
  }
  if (!notes.length) throw new Error("Write at least one note.");
  return { notes, duration: at };
};

export type Pcm = { rate: number; channels: Float32Array[] };

/**
 * Cuts the silence after the last sound and turns down anything that would clip.
 * `normalize` also turns a quiet render up to the same peak.
 */
export const finishPcm = ({ rate, channels }: Pcm, normalize = false): Pcm => {
  let last = 0;
  let peak = 0;
  for (const data of channels)
    for (let i = 0; i < data.length; i++) {
      const level = Math.abs(data[i]);
      if (level > peak) peak = level;
      if (level > 0.0005 && i > last) last = i;
    }
  if (peak === 0) throw new Error("The result is silent. Try another instrument, patch or register.");
  const end = Math.min(channels[0].length, last + Math.round(rate * 0.1));
  const gain = normalize || peak > 0.89 ? 0.89 / peak : 1;
  return { rate, channels: channels.map((data) => data.slice(0, end).map((s) => s * gain)) };
};
