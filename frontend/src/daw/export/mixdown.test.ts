import { describe, expect, it } from "vitest";
import {
  DEFAULT_TAIL_SECONDS, MAX_TAIL_SECONDS, MixdownError, SILENT_TRACK_ID, assertRenderable, clampTail, gainToDb,
  mixEnd, trackStatesOf, withMasterVolume, withTailTrack,
} from "./mixdownCore";

// Plain objects stand in for the library's tracks; the helpers only read these fields.
const buffer = (sampleRate = 48000, length = 100) => ({ sampleRate, length }) as unknown as AudioBuffer;
const clip = (id: string, start: number, duration: number, withAudio = true) =>
  ({ id, start, duration, offset: 0, sourceDuration: duration, gain: 0.5, audioBuffer: withAudio ? buffer() : undefined,
    fadeIn: { duration: 1, type: "linear" }, fadeOut: { duration: 1, type: "linear" } }) as any;
const track = (id: string, clips: any[]) => ({ id, name: id, clips, panLaw: "mono" }) as any;
const silence = (rate: number) => buffer(rate, Math.round(rate * 0.01));

describe("gainToDb", () => {
  it("maps linear gain like the live master volume", () => {
    expect(gainToDb(1)).toBe(0);
    expect(gainToDb(0.5)).toBeCloseTo(-6.0206, 3);
    expect(gainToDb(2)).toBeCloseTo(6.0206, 3);
    expect(gainToDb(0)).toBe(-Infinity);
  });
});

describe("clampTail", () => {
  it("defaults, clamps and ignores junk", () => {
    expect(clampTail(undefined)).toBe(DEFAULT_TAIL_SECONDS);
    expect(clampTail(NaN)).toBe(DEFAULT_TAIL_SECONDS);
    expect(clampTail(-2)).toBe(0);
    expect(clampTail(1000)).toBe(MAX_TAIL_SECONDS);
    expect(clampTail(2.5)).toBe(2.5);
  });
});

describe("withMasterVolume", () => {
  it("sets the master node's volume in dB, then runs the chain on the same nodes", () => {
    const calls: unknown[][] = [];
    const inner = ((...args: unknown[]) => { calls.push(args); return undefined; }) as any;
    const masterVolume = { volume: { value: 0 } } as any;
    const destination = {} as any;
    const fn = withMasterVolume(inner, 0.5);
    fn(masterVolume, destination, true);
    expect(masterVolume.volume.value).toBeCloseTo(-6.0206, 3);
    expect(calls).toEqual([[masterVolume, destination, true]]);
  });

  it("has the volume in place before the inner chain runs, and silences at 0", () => {
    // The library's offline render makes `new Volume(0)` and then calls the effects function once;
    // nothing resets the node afterwards, so setting it first is enough.
    const seen: number[] = [];
    const masterVolume = { volume: { value: 0 } } as any;
    const inner = (() => { seen.push(masterVolume.volume.value); return undefined; }) as any;
    withMasterVolume(inner, 1.5)(masterVolume, {} as any, true);
    withMasterVolume(inner, 0)(masterVolume, {} as any, true);
    expect(seen[0]).toBeCloseTo(3.5218, 3);
    expect(seen[1]).toBe(-Infinity);
  });

  it("keeps the inner function's cleanup", () => {
    const cleanup = () => {};
    const fn = withMasterVolume((() => cleanup) as any, 1);
    expect(fn({ volume: { value: 5 } } as any, {} as any, true)).toBe(cleanup);
  });
});

describe("trackStatesOf", () => {
  it("reads each track's mix, with defaults for a track the mixer does not know", () => {
    const tracks = [track("a", []), track("b", [])];
    const mixer = new Map([["a", { volume: 0.7, muted: true, soloed: false, pan: -0.5, panLaw: "stereo" }]]);
    expect(trackStatesOf(tracks, mixer as any)).toEqual([
      { muted: true, soloed: false, volume: 0.7, pan: -0.5, panLaw: "stereo" },
      { muted: false, soloed: false, volume: 1, pan: 0, panLaw: undefined },
    ]);
  });
});

describe("mixEnd", () => {
  it("is the end of the last clip on any track", () => {
    expect(mixEnd([])).toBe(0);
    expect(mixEnd([track("a", [clip("1", 0, 2)]), track("b", [clip("2", 4, 3.5)])])).toBe(7.5);
  });
});

describe("assertRenderable", () => {
  it("refuses an empty project and clips with no audio yet", () => {
    expect(() => assertRenderable([track("a", [])])).toThrow(MixdownError);
    expect(() => assertRenderable([track("a", [clip("1", 0, 1, false)])])).toThrow(/loading/);
    expect(() => assertRenderable([track("a", [clip("1", 0, 1)])])).not.toThrow();
  });
});

describe("withTailTrack", () => {
  const tracks = [track("a", [clip("1", 0, 2)]), track("b", [clip("2", 1, 5)])];
  const states = [
    { muted: false, soloed: false, volume: 1, pan: -1 },
    { muted: false, soloed: false, volume: 1, pan: 1 },
  ];

  it("adds one silent stereo track whose clip ends `tail` seconds after the last clip", () => {
    const out = withTailTrack(tracks, states, 3, silence);
    expect(out.tracks).toHaveLength(3);
    expect(out.states).toHaveLength(3);
    const added = out.tracks[2];
    expect(added.id).toBe(SILENT_TRACK_ID);
    expect(added.panLaw).toBeUndefined();
    expect(added.clips).toHaveLength(1);
    const c = added.clips[0];
    expect(c.start + c.duration).toBeCloseTo(6 + 3, 6);
    expect(c.duration).toBeCloseTo(0.01, 6);
    expect(c.offset).toBe(0);
    expect(c.gain).toBe(1);
    expect(c.fadeIn).toBeUndefined();
    expect(c.fadeOut).toBeUndefined();
  });

  it("leaves the real tracks and states as they were", () => {
    const out = withTailTrack(tracks, states, 3, silence);
    expect(out.tracks.slice(0, 2)).toEqual(tracks);
    expect(out.states.slice(0, 2)).toEqual(states);
    expect(out.states[2]).toEqual({ muted: false, soloed: false, volume: 1, pan: 0 });
  });

  it("is soloed when a track is, so the solo does not mute it", () => {
    const soloed = [{ ...states[0], soloed: true }, states[1]];
    expect(withTailTrack(tracks, soloed, 1, silence).states[2].soloed).toBe(true);
  });

  it("takes the sample rate of the first decoded clip", () => {
    const rates: number[] = [];
    withTailTrack(tracks, states, 1, (r) => { rates.push(r); return silence(r); });
    expect(rates).toEqual([48000]);
  });

  it("with no tail still ends at the last clip", () => {
    const c = withTailTrack(tracks, states, 0, silence).tracks[2].clips[0];
    expect(c.start + c.duration).toBeCloseTo(6, 6);
  });

  it("starts the silent clip at 0 at the earliest", () => {
    const c = withTailTrack([track("a", [clip("1", 0, 0.001)])], [states[0]], 0, silence).tracks[1].clips[0];
    expect(c.start).toBe(0);
  });

  it("refuses a project with no decoded audio", () => {
    expect(() => withTailTrack([track("a", [])], [states[0]], 3, silence)).toThrow(MixdownError);
  });
});
