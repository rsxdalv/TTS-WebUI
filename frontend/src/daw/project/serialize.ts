// Unit 9: the project document <-> the arrangement's tracks.
//
// Loading goes through arrangement.setTracks(): it replaces every track and
// clears the undo history, so opening a project leaves no undo step. A track id
// that was already in the arrangement keeps its old mix through setTracks, so
// the document's mixer values are written explicitly afterwards (undoable:
// false, which is not an undo step either).
//
// Clips are built as the library's own "loading clip" shape ({ id, src, start,
// duration, offset, gain, fades }), which is what audioTrack({ src }) makes too;
// building it directly keeps this file free of a runtime import of
// @waveform-playlist/core (a transitive package, not one of ours).
import { audioRefFromUrl, audioUrl } from "../api";
import type { Arrangement } from "../context";
import { PROJECT_VERSION } from "../types";
import type { DocClip, DocTrack, Fade, FadeType, ProjectDoc } from "../types";

type LibTrack = ReturnType<Arrangement["getTracks"]>[number];
type LibClip = LibTrack["clips"][number];

const DEFAULT_SAMPLE_RATE = 48000;
const FADE_TYPES: readonly FadeType[] = ["linear", "logarithmic", "sCurve", "exponential"];

/** A new empty document (version 1, master volume 1, no tracks, sampleRate 48000 unless given). */
export function emptyProject(id: string, name?: string, sampleRate?: number): ProjectDoc {
  return {
    version: PROJECT_VERSION,
    id,
    name: name && name.trim() ? name : "Untitled",
    sampleRate: sampleRate && sampleRate > 0 ? sampleRate : DEFAULT_SAMPLE_RATE,
    master: { volume: 1, effects: [] },
    tracks: [],
  };
}

const finite = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const atLeast0 = (v: unknown, fallback: number): number => Math.max(0, finite(v, fallback));

/** Keep a fade only when it does something; the library's fade type is optional, the document's is not. */
function readFade(f: { duration?: number; type?: string } | undefined): Fade | undefined {
  if (!f) return undefined;
  const duration = finite(f.duration, 0);
  if (duration <= 0) return undefined;
  const type = FADE_TYPES.includes(f.type as FadeType) ? (f.type as FadeType) : "linear";
  return { duration, type };
}

function toLibClip(projectId: string, c: DocClip): LibClip {
  const clip: Record<string, unknown> = {
    id: c.id,
    src: audioUrl(projectId, c.audioRef),
    name: c.name,
    start: atLeast0(c.start, 0),
    offset: atLeast0(c.offset, 0),
    duration: atLeast0(c.duration, 0),
    gain: atLeast0(c.gain, 1),
  };
  const fadeIn = readFade(c.fadeIn);
  const fadeOut = readFade(c.fadeOut);
  if (fadeIn) clip.fadeIn = fadeIn;
  if (fadeOut) clip.fadeOut = fadeOut;
  return clip as unknown as LibClip;
}

function toLibTrack(projectId: string, t: DocTrack): LibTrack {
  return {
    id: t.id,
    kind: "audio",
    name: t.name,
    clips: t.clips.map((c) => toLibClip(projectId, c)),
    muted: !!t.muted,
    soloed: !!t.soloed,
    volume: atLeast0(t.volume, 1),
    pan: Math.max(-1, Math.min(1, finite(t.pan, 0))),
  } as LibTrack;
}

/** Replace the arrangement's tracks, clips (src = audioUrl(doc.id, audioRef)), fades, gains and mixer state (volume, pan, mute, solo) from doc.tracks. Not master or effects. */
export function applyTracks(arrangement: Arrangement, doc: ProjectDoc): void {
  const tracks = doc.tracks.map((t) => toLibTrack(doc.id, t));
  arrangement.setTracks(tracks);
  const quiet = { undoable: false } as const;
  for (const t of tracks) {
    arrangement.setTrackVolume(t.id, t.volume, quiet);
    arrangement.setTrackPan(t.id, t.pan, quiet);
    arrangement.setTrackMute(t.id, t.muted, quiet);
    arrangement.setTrackSolo(t.id, t.soloed, quiet);
  }
}

/** The fields both clip kinds (loaded and loading) have, as far as reading needs them. */
interface ReadableClip {
  id: string;
  src?: unknown;
  start?: number;
  duration?: number;
  offset?: number;
  name?: string;
  gain?: number;
  fadeIn?: { duration?: number; type?: string };
  fadeOut?: { duration?: number; type?: string };
}

/**
 * A clip as a document clip, or null when it cannot be saved: its source is not
 * one of our project audio URLs (a file or blob not uploaded yet) or it has no
 * usable length.
 */
function toDocClip(clip: LibClip): DocClip | null {
  const c = clip as unknown as ReadableClip;
  if (typeof c.src !== "string") return null;
  const ref = audioRefFromUrl(c.src);
  if (!ref) return null;
  const duration = finite(c.duration, 0);
  if (duration <= 0) return null;
  const out: DocClip = {
    id: c.id,
    audioRef: ref.audioRef,
    name: c.name ?? "",
    start: atLeast0(c.start, 0),
    offset: atLeast0(c.offset, 0),
    duration,
    gain: atLeast0(c.gain, 1),
  };
  const fadeIn = readFade(c.fadeIn);
  const fadeOut = readFade(c.fadeOut);
  if (fadeIn) out.fadeIn = fadeIn;
  if (fadeOut) out.fadeOut = fadeOut;
  return out;
}

/** The arrangement as document tracks (clip audioRef parsed back from the clip src). Effects arrays are left empty here: the bridge in effects/bridge.ts fills them. */
export function readTracks(arrangement: Arrangement): DocTrack[] {
  const mixer = arrangement.getMixer();
  const out: DocTrack[] = [];
  for (const t of arrangement.getTracks()) {
    // The mixer holds the current values; the track's own fields are only what it entered with.
    const m = mixer.get(t.id);
    const clips: DocClip[] = [];
    for (const c of t.clips) {
      const dc = toDocClip(c);
      if (dc) clips.push(dc);
    }
    out.push({
      id: t.id,
      name: t.name,
      volume: atLeast0(m?.volume ?? t.volume, 1),
      pan: Math.max(-1, Math.min(1, finite(m?.pan ?? t.pan, 0))),
      muted: !!(m?.muted ?? t.muted),
      soloed: !!(m?.soloed ?? t.soloed),
      effects: [],
      clips,
    });
  }
  return out;
}

/**
 * How many clips readTracks leaves out because they are not in the project's
 * audio yet (a take or file whose upload has not finished or has failed). The
 * autosave tells the person, so audio is never dropped from a save silently.
 */
export function countUnsavedClips(arrangement: Arrangement): number {
  let n = 0;
  for (const t of arrangement.getTracks()) {
    for (const c of t.clips) if (!toDocClip(c)) n++;
  }
  return n;
}

/** End of the last clip, seconds (0 for none). */
export function projectEnd(doc: ProjectDoc): number {
  let end = 0;
  for (const t of doc.tracks) {
    for (const c of t.clips) end = Math.max(end, c.start + c.duration);
  }
  return end;
}
