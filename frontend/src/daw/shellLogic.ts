// Unit 12 (page shell): the small pure rules of DawProvider, kept apart so they can be tested without the audio library.

/** The library's change kinds that are not edits by the person: audio arriving, recomputed peaks, a take's mute. */
const NOT_EDITS: ReadonlySet<string> = new Set(["load", "recompute", "recording"]);

/** Whether an arrangement change makes the project dirty. */
export function isEditChange(type: string): boolean {
  return !NOT_EDITS.has(type);
}

export const MASTER_VOLUME_MAX = 1.5;

/** The master volume as the document holds it: finite, 0..1.5 (1 = unchanged). A value that is not a number gives 1. */
export function clampMasterVolume(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return 1;
  return Math.min(MASTER_VOLUME_MAX, Math.max(0, v));
}

export const DEFAULT_PROJECT_NAME = "Untitled project";
export const DEFAULT_SAMPLE_RATE = 48000;
