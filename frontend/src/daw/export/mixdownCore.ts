// Unit 11 (mixdown and export) owns this file: the parts of the mixdown that need no React and no Tone,
// so they can be tested on their own.
import type { Arrangement, EffectsHandle } from "../context";
import type { useExportWav } from "@waveform-playlist/browser/tone";
import type { ArrangementTrack, AudioClip, ClipTrack } from "@waveform-playlist/core";

export interface MixdownResult {
  blob: Blob;
  duration: number;
  sampleRate: number;
}

/** What exportWav takes: every clip is loaded (AudioClip). assertRenderable narrows to it. */
type Track = ClipTrack;
type Clip = AudioClip;
type Mixer = ReturnType<Arrangement["getMixer"]>;
type ExportWav = ReturnType<typeof useExportWav>["exportWav"];
type TrackState = NonNullable<Parameters<ExportWav>[1][number]>;
type OfflineEffectsFunction = ReturnType<EffectsHandle["createOfflineEffectsFunction"]>;

export const DEFAULT_TAIL_SECONDS = 3;
export const MAX_TAIL_SECONDS = 30;
export const SILENT_TRACK_ID = "daw-export-silent-track";
export const SILENT_CLIP_ID = "daw-export-silent-clip";
/** Length of the silent clip that fixes the end of the export. */
const SILENT_CLIP_SECONDS = 0.01;

/** Thrown for a problem the person can act on (nothing to export, audio still loading). */
export class MixdownError extends Error {}

/** Linear gain to decibels, the way the library sets its master volume node (0 is silence). */
export function gainToDb(gain: number): number {
  return gain <= 0 ? -Infinity : 20 * Math.log10(gain);
}

/** A tail in seconds that is finite and within 0..MAX_TAIL_SECONDS; anything else gives the default. */
export function clampTail(seconds: number | undefined): number {
  if (seconds === undefined || !Number.isFinite(seconds)) return DEFAULT_TAIL_SECONDS;
  return Math.min(MAX_TAIL_SECONDS, Math.max(0, seconds));
}

/**
 * The library's export ignores the master volume slider. Live, the slider sets
 * the volume of the node at the head of the master chain
 * (masterVolume.volume.value = dB); this does the same on the offline copy,
 * then builds the effects chain behind it.
 */
export function withMasterVolume(inner: OfflineEffectsFunction, volume: number): OfflineEffectsFunction {
  return (masterVolume, destination, isOffline) => {
    masterVolume.volume.value = gainToDb(volume);
    return inner(masterVolume, destination, isOffline);
  };
}

/** The mix of each track as the export wants it, in the order of `tracks`. */
export function trackStatesOf(tracks: readonly Track[], mixer: Mixer): TrackState[] {
  return tracks.map((t) => {
    const m = mixer.get(t.id);
    return {
      muted: !!m?.muted,
      soloed: !!m?.soloed,
      volume: m?.volume ?? 1,
      pan: m?.pan ?? 0,
      panLaw: m?.panLaw,
    };
  });
}

/** Where the last clip ends, in seconds (0 for no clips). */
export function mixEnd(tracks: readonly Track[]): number {
  let end = 0;
  for (const t of tracks) for (const c of t.clips) end = Math.max(end, c.start + c.duration);
  return end;
}

/**
 * Throws a MixdownError when there is nothing to render or a clip has no
 * decoded audio yet; afterwards the tracks hold only loaded clips.
 */
export function assertRenderable(tracks: readonly ArrangementTrack[]): asserts tracks is readonly Track[] {
  let clips = 0;
  for (const t of tracks) {
    for (const c of t.clips) {
      clips++;
      if (!(c as Clip).audioBuffer) throw new MixdownError("Some audio is still loading. Try again in a moment.");
    }
  }
  if (clips === 0) throw new MixdownError("Nothing to export: add some audio first.");
}

/** A short stereo silence. Constructed without a context, so none has to be closed. */
export function createSilence(sampleRate: number): AudioBuffer {
  const length = Math.max(1, Math.round(sampleRate * SILENT_CLIP_SECONDS));
  return new AudioBuffer({ numberOfChannels: 2, length, sampleRate });
}

/**
 * Adds a silent stereo track whose clip ends `tailSeconds` after the last clip.
 * It fixes two things the library does on its own: an all-mono project would
 * export as mono (pan lost), and the export would stop 0.1 s after the last
 * clip (reverb tails cut). The pan law of the new track is left on automatic.
 * `makeSilence` is for tests.
 */
export function withTailTrack(
  tracks: readonly Track[],
  states: readonly TrackState[],
  tailSeconds: number,
  makeSilence: (sampleRate: number) => AudioBuffer = createSilence
): { tracks: Track[]; states: TrackState[] } {
  let template: { track: Track; clip: Clip } | undefined;
  for (const track of tracks) {
    const clip = track.clips.find((c) => c.audioBuffer);
    if (clip) {
      template = { track, clip };
      break;
    }
  }
  if (!template) throw new MixdownError("Nothing to export: add some audio first.");

  const silence = makeSilence(template.clip.audioBuffer!.sampleRate);
  const duration = silence.length / silence.sampleRate;
  const end = mixEnd(tracks) + clampTail(tailSeconds);
  const clip: Clip = {
    ...template.clip,
    id: SILENT_CLIP_ID,
    audioBuffer: silence,
    start: Math.max(0, end - duration),
    offset: 0,
    duration,
    sourceDuration: duration,
    gain: 1,
    fadeIn: undefined,
    fadeOut: undefined,
  };
  const silent: Track = { ...template.track, id: SILENT_TRACK_ID, name: "tail", panLaw: undefined, clips: [clip] };
  // Soloed when any track is, so the solo does not mute it (it is silent either way).
  const state: TrackState = { muted: false, soloed: states.some((s) => s.soloed), volume: 1, pan: 0 };
  return { tracks: [...tracks, silent], states: [...states, state] };
}
