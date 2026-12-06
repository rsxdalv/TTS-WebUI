// Unit 16 (fades): the arithmetic of fades, free of React and of the library so it can be tested alone.
import type { FadeType } from "../types";

/** A fade as the library and the document both hold it (the type is optional in the library). */
export interface FadeLike {
  duration: number;
  type?: FadeType;
}

export const FADE_TYPES: { value: FadeType; label: string }[] = [
  { value: "linear", label: "Linear" },
  { value: "logarithmic", label: "Logarithmic" },
  { value: "sCurve", label: "S-curve" },
  { value: "exponential", label: "Exponential" },
];

export const DEFAULT_FADE_TYPE: FadeType = "linear";

/** A fade shorter than this (seconds) is no fade: it is removed. */
export const MIN_FADE = 0.005;

export type FadeSide = "in" | "out";

/** Seconds that one pixel stands for at this zoom. */
export function secondsPerPixel(samplesPerPixel: number, sampleRate: number): number {
  return sampleRate > 0 ? samplesPerPixel / sampleRate : 0;
}

/** Width in pixels of a fade of `seconds` seconds. */
export function fadeWidthPx(seconds: number, samplesPerPixel: number, sampleRate: number): number {
  const spp = secondsPerPixel(samplesPerPixel, sampleRate);
  return spp > 0 ? Math.max(0, seconds) / spp : 0;
}

/**
 * The longest a fade of this side may be: the clip's length less the opposite
 * fade, so the two never overlap.
 */
export function maxFade(clipDuration: number, otherFade: number): number {
  return Math.max(0, clipDuration - Math.max(0, otherFade));
}

/** Clamp a duration to 0..max; NaN and infinities become 0. */
export function clampFade(seconds: number, max: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.min(Math.max(0, seconds), Math.max(0, max));
}

/**
 * The fade duration after a drag of `dxPx` pixels to the right from a start of
 * `startSeconds`. A fade-in grows to the right, a fade-out to the left.
 */
export function fadeFromDrag(
  side: FadeSide,
  startSeconds: number,
  dxPx: number,
  samplesPerPixel: number,
  sampleRate: number,
  max: number,
): number {
  const delta = dxPx * secondsPerPixel(samplesPerPixel, sampleRate);
  return clampFade(side === "in" ? startSeconds + delta : startSeconds - delta, max);
}

/**
 * The fade to store for a duration: below MIN_FADE it is removed (undefined),
 * otherwise the old type is kept (or the default).
 */
export function nextFade(duration: number, previous: FadeLike | undefined, type?: FadeType): FadeLike | undefined {
  if (!(duration >= MIN_FADE)) return undefined;
  return { duration, type: type ?? previous?.type ?? DEFAULT_FADE_TYPE };
}

/** The same fade with another type; with no fade there is nothing to type. */
export function retype(previous: FadeLike | undefined, type: FadeType): FadeLike | undefined {
  return previous ? { ...previous, type } : undefined;
}

/** Seconds as the text of a field: at most 3 decimals, no trailing zeros. */
export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0";
  return String(Math.round(seconds * 1000) / 1000);
}

/** The text of a field as seconds, or null when it is not a number. */
export function parseSeconds(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// A clip still loading has no start or duration yet (the library's LoadingClip).
interface PickableClip {
  id: string;
  start?: number;
  duration?: number;
}

/**
 * The clip the fade fields act on. The library has a selected track but no
 * selected clip, so: the clip last pressed in the timeline (if it still
 * exists), else the clip of the selected track under the cursor, else its
 * first clip, else nothing.
 */
export function pickTarget<T extends { id: string; clips: readonly PickableClip[] }>(
  tracks: readonly T[],
  pickedClipId: string | null,
  selectedTrackId: string | null,
  cursor: number,
): { trackId: string; clip: T["clips"][number] } | null {
  if (pickedClipId) {
    for (const t of tracks) {
      const clip = t.clips.find((c) => c.id === pickedClipId);
      if (clip) return { trackId: t.id, clip };
    }
  }
  const track = tracks.find((t) => t.id === selectedTrackId);
  if (!track || track.clips.length === 0) return null;
  const sorted = [...track.clips].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  const under = sorted.find((c) => (c.start ?? 0) <= cursor && cursor < (c.start ?? 0) + (c.duration ?? 0));
  return { trackId: track.id, clip: under ?? sorted[0] };
}
