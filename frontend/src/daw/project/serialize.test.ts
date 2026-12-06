import { describe, expect, it, vi } from "vitest";
import type { Arrangement } from "../context";
import type { DocTrack, ProjectDoc } from "../types";

// api.ts is unit 8's; here only the URL <-> ref pair matters.
vi.mock("../api", () => ({
  audioUrl: (projectId: string, ref: string) => `/api/daw/projects/${projectId}/audio/${ref}`,
  audioRefFromUrl: (url: string) => {
    const m = /^\/api\/daw\/projects\/([^/]+)\/audio\/([^/]+)$/.exec(url);
    return m ? { projectId: m[1], audioRef: m[2] } : null;
  },
}));

import { applyTracks, emptyProject, projectEnd, readTracks } from "./serialize";

/** The slice of the library's arrangement these functions use. */
function fakeArrangement() {
  const calls: unknown[][] = [];
  let tracks: any[] = [];
  const mixer = new Map<string, any>();
  const arr = {
    getTracks: () => tracks,
    getMixer: () => mixer,
    setTracks: (t: any[]) => {
      calls.push(["setTracks", t.length]);
      tracks = t;
      for (const x of t) if (!mixer.has(x.id)) mixer.set(x.id, { volume: x.volume, pan: x.pan, muted: x.muted, soloed: x.soloed });
    },
    setTrackVolume: (id: string, v: number, o?: unknown) => { calls.push(["volume", id, v, o]); mixer.set(id, { ...mixer.get(id), volume: v }); },
    setTrackPan: (id: string, v: number, o?: unknown) => { calls.push(["pan", id, v, o]); mixer.set(id, { ...mixer.get(id), pan: v }); },
    setTrackMute: (id: string, v: boolean, o?: unknown) => { calls.push(["mute", id, v, o]); mixer.set(id, { ...mixer.get(id), muted: v }); },
    setTrackSolo: (id: string, v: boolean, o?: unknown) => { calls.push(["solo", id, v, o]); mixer.set(id, { ...mixer.get(id), soloed: v }); },
  };
  return { arr: arr as unknown as Arrangement, calls, mixer };
}

const track = (over: Partial<DocTrack> = {}): DocTrack => ({
  id: "t1", name: "Voice", volume: 0.8, pan: -0.5, muted: false, soloed: true, effects: [],
  clips: [{
    id: "c1", audioRef: "abcd1234-voice.wav", name: "Take 1", start: 1, offset: 0.5, duration: 4, gain: 0.9,
    fadeIn: { duration: 1, type: "sCurve" }, fadeOut: { duration: 2, type: "exponential" },
  }],
  ...over,
});
const doc = (tracks: DocTrack[]): ProjectDoc => ({ ...emptyProject("song", "Song", 44100), tracks });

describe("emptyProject", () => {
  it("is version 1 with defaults", () => {
    const d = emptyProject("p1");
    expect(d).toMatchObject({ version: 1, id: "p1", name: "Untitled", sampleRate: 48000, tracks: [] });
    expect(d.master).toEqual({ volume: 1, effects: [] });
  });
  it("takes a name and rate", () => {
    expect(emptyProject("p1", "Mine", 44100)).toMatchObject({ name: "Mine", sampleRate: 44100 });
  });
});

describe("applyTracks", () => {
  it("builds loading clips from audioUrl and sets the mixer without undo steps", () => {
    const { arr, calls } = fakeArrangement();
    applyTracks(arr, doc([track()]));
    const [t] = arr.getTracks() as any[];
    expect(t).toMatchObject({ id: "t1", kind: "audio", name: "Voice" });
    expect(t.clips[0]).toEqual({
      id: "c1", src: "/api/daw/projects/song/audio/abcd1234-voice.wav", name: "Take 1",
      start: 1, offset: 0.5, duration: 4, gain: 0.9,
      fadeIn: { duration: 1, type: "sCurve" }, fadeOut: { duration: 2, type: "exponential" },
    });
    const mixerCalls = calls.filter((c) => c[0] !== "setTracks");
    expect(mixerCalls).toHaveLength(4);
    for (const c of mixerCalls) expect(c[3]).toEqual({ undoable: false });
  });

  it("overrides the mix an existing track id kept", () => {
    const { arr, mixer } = fakeArrangement();
    applyTracks(arr, doc([track({ volume: 1, pan: 0, soloed: false })]));
    applyTracks(arr, doc([track({ volume: 0.3, pan: 1, muted: true, soloed: false })]));
    expect(mixer.get("t1")).toMatchObject({ volume: 0.3, pan: 1, muted: true, soloed: false });
  });

  it("drops fades without length and clamps bad numbers", () => {
    const { arr } = fakeArrangement();
    const t = track({ volume: -2, pan: 7 });
    t.clips[0].fadeIn = { duration: 0, type: "linear" };
    applyTracks(arr, doc([t]));
    const [lt] = arr.getTracks() as any[];
    expect(lt.volume).toBe(0);
    expect(lt.pan).toBe(1);
    expect(lt.clips[0].fadeIn).toBeUndefined();
  });

  it("an empty document leaves no tracks", () => {
    const { arr } = fakeArrangement();
    applyTracks(arr, doc([]));
    expect(arr.getTracks()).toEqual([]);
  });
});

describe("readTracks", () => {
  it("round-trips what applyTracks wrote", () => {
    const { arr } = fakeArrangement();
    const original = doc([track(), track({ id: "t2", name: "Empty", clips: [], volume: 1, pan: 0, soloed: false, muted: true })]);
    applyTracks(arr, original);
    expect(readTracks(arr)).toEqual(original.tracks);
  });

  it("reads the current mixer, not what the track entered with", () => {
    const { arr } = fakeArrangement();
    applyTracks(arr, doc([track()]));
    arr.setTrackVolume("t1", 0.2);
    expect(readTracks(arr)[0].volume).toBe(0.2);
  });

  it("skips clips whose source is not a project audio URL or has no length", () => {
    const { arr } = fakeArrangement();
    applyTracks(arr, doc([track()]));
    const t = (arr.getTracks() as any[])[0];
    t.clips.push(
      { id: "b", src: "blob:http://x/1", start: 0, duration: 1, offset: 0, gain: 1 },
      { id: "n", src: "/api/daw/projects/song/audio/aaaaaaaa-n.wav" },
      { id: "u", start: 0, duration: 1, offset: 0, gain: 1 }
    );
    expect(readTracks(arr)[0].clips.map((c) => c.id)).toEqual(["c1"]);
  });

  it("gives every fade a type", () => {
    const { arr } = fakeArrangement();
    applyTracks(arr, doc([track()]));
    (arr.getTracks() as any[])[0].clips[0].fadeOut = { duration: 1.5 };
    expect(readTracks(arr)[0].clips[0].fadeOut).toEqual({ duration: 1.5, type: "linear" });
  });
});

describe("projectEnd", () => {
  it("is 0 without clips", () => {
    expect(projectEnd(doc([]))).toBe(0);
    expect(projectEnd(doc([track({ clips: [] })]))).toBe(0);
  });
  it("is the end of the last clip across tracks", () => {
    const late = track({ id: "t2", clips: [{ id: "x", audioRef: "aaaaaaaa-x.wav", name: "", start: 10, offset: 0, duration: 2.5, gain: 1 }] });
    expect(projectEnd(doc([track(), late]))).toBe(12.5);
  });
});
