// Unit 16 (fades). Numeric fade in/out duration and curve type for the selected clip.
//
// The library has no "selected clip": only a selected track. So the target is,
// in this order: the clip last pressed in the timeline (if it still exists),
// the clip of the selected track under the cursor, the first clip of the
// selected track.
import { useEffect, useMemo, useState } from "react";
import { useArrangementTracks, useCurrentTime } from "@waveform-playlist/browser";
import { Input } from "@/components/ui/input";
import { useDaw } from "../context";
import type { Arrangement } from "../context";
import type { FadeType } from "../types";
import {
  DEFAULT_FADE_TYPE,
  FADE_TYPES,
  clampFade,
  formatSeconds,
  maxFade,
  nextFade,
  parseSeconds,
  pickTarget,
  retype,
  type FadeSide,
} from "./fadeMath";

type Tracks = ReturnType<typeof useArrangementTracks>;
type Clip = Tracks[number]["clips"][number];

type Target = NonNullable<ReturnType<typeof pickTarget<Tracks[number]>>>;

/** Remembers the clip last pressed in the timeline (its drag header carries the id). */
function usePickedClip(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      const container = target?.closest?.("[data-clip-container]");
      if (!container) return;
      const clipId = container.querySelector("[data-clip-id]:not([data-boundary-edge])")?.getAttribute("data-clip-id");
      if (clipId) setId(clipId);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, []);
  return id;
}

/** One undo step; skipped when the clip has gone. */
function writeFade(
  arrangement: Arrangement,
  target: Target,
  side: FadeSide,
  make: (clip: Clip) => ReturnType<typeof nextFade>,
) {
  const key = side === "in" ? "fadeIn" : "fadeOut";
  const own = !arrangement.inTransaction;
  if (own) arrangement.beginTransaction();
  arrangement.updateTrack(target.trackId, (track) => ({
    ...track,
    clips: track.clips.map((c) => (c.id === target.clip.id ? { ...c, [key]: make(c) } : c)),
  }));
  if (own) arrangement.commitTransaction();
}

const selectClass =
  "h-8 rounded-md border border-input bg-background px-2 text-xs disabled:cursor-not-allowed disabled:opacity-50";

function SideFields({
  side,
  target,
  disabled,
}: {
  side: FadeSide;
  target: Target | null;
  disabled: boolean;
}) {
  const { arrangement, markDirty } = useDaw();
  const clip = target?.clip;
  const fade = side === "in" ? clip?.fadeIn : clip?.fadeOut;
  const other = side === "in" ? clip?.fadeOut : clip?.fadeIn;
  const max = clip ? maxFade(clip.duration ?? 0, other?.duration ?? 0) : 0;
  const stored = formatSeconds(fade?.duration ?? 0);
  const [draft, setDraft] = useState(stored);
  // The type chosen while there is no fade yet: used when a duration is typed.
  const [pendingType, setPendingType] = useState<FadeType>(DEFAULT_FADE_TYPE);
  const clipId = clip?.id;

  // Follow the clip, undo/redo and handle drags.
  useEffect(() => setDraft(stored), [stored, clipId]);

  const commit = () => {
    if (!target) return;
    const parsed = parseSeconds(draft);
    if (parsed === null) {
      setDraft(stored);
      return;
    }
    const seconds = clampFade(parsed, max);
    setDraft(formatSeconds(seconds));
    if (seconds === (fade?.duration ?? 0)) return;
    writeFade(arrangement, target, side, (c) => nextFade(seconds, side === "in" ? c.fadeIn : c.fadeOut, pendingType));
    markDirty();
  };

  const onType = (type: FadeType) => {
    setPendingType(type);
    if (!target || !fade) return;
    writeFade(arrangement, target, side, (c) => retype(side === "in" ? c.fadeIn : c.fadeOut, type));
    markDirty();
  };

  const label = side === "in" ? "Fade in" : "Fade out";
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Input
        type="text"
        inputMode="decimal"
        aria-label={`${label} duration in seconds`}
        title={clip ? `0 to ${formatSeconds(max)} s` : "Select a clip"}
        className="h-8 w-16 px-2 text-xs"
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          else if (e.key === "Escape") setDraft(stored);
          // keep the timeline's shortcuts (space, S, delete ...) out of the field
          e.stopPropagation();
        }}
      />
      <span className="text-xs text-muted-foreground">s</span>
      <select
        aria-label={`${label} curve`}
        className={selectClass}
        value={fade?.type ?? pendingType}
        disabled={disabled}
        onChange={(e) => onType(e.target.value as FadeType)}
      >
        {FADE_TYPES.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Numeric fade in/out duration and curve type for the selected clip. */
export function FadeFields() {
  const { arrangement, selectedTrackId } = useDaw();
  const tracks = useArrangementTracks(arrangement);
  const { currentTime } = useCurrentTime();
  const picked = usePickedClip();
  const target = useMemo(
    () => pickTarget(tracks, picked, selectedTrackId, currentTime),
    [tracks, picked, selectedTrackId, currentTime],
  );
  const disabled = !target;
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1"
      data-daw-fade-fields
      title={target ? `Fades of "${target.clip.name ?? "clip"}"` : "Select a clip to set its fades"}
    >
      <SideFields side="in" target={target} disabled={disabled} />
      <SideFields side="out" target={target} disabled={disabled} />
    </div>
  );
}
