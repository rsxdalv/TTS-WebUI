// Unit 15 (clip tools). Exports: ClipTools (the contract) and three pure helpers
// the tests use (findTargetClip, canSplitAt, duplicateStart).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  useArrangementTracks,
  useClipSplitting,
  useCurrentTime,
  useIsPlaying,
  usePlaybackRefs,
} from "@waveform-playlist/browser";
import type { ArrangementTrack, AudioClip } from "@waveform-playlist/core";
import { Button } from "../../components/ui/button";
import { useDaw } from "../context";

/**
 * The library has no clip selection (only a selected TRACK and a time
 * selection). The clip the tools act on is therefore the clip of the selected
 * track that the playhead is in (any track when none is selected).
 */
export interface ClipTarget {
  trackId: string;
  clip: AudioClip;
}

/** Seconds: closer than this to a clip edge is "at the edge". */
const EPS = 1e-3;

type TrackClip = ArrangementTrack["clips"][number];

/** A loaded clip; a clip whose audio is still loading has no sourceDuration. */
function isLoaded(c: TrackClip): c is AudioClip {
  return typeof (c as Partial<AudioClip>).sourceDuration === "number";
}

/** The clip under `time` on the selected track (or on the first track that has one). */
export function findTargetClip(
  tracks: readonly ArrangementTrack[],
  selectedTrackId: string | null,
  time: number
): ClipTarget | null {
  const candidates = selectedTrackId ? tracks.filter((t) => t.id === selectedTrackId) : tracks;
  for (const t of candidates) {
    for (const c of t.clips) {
      if (isLoaded(c) && time >= c.start - EPS && time <= c.start + c.duration + EPS) {
        return { trackId: t.id, clip: c };
      }
    }
  }
  return null;
}

/** Splitting needs the playhead strictly inside the clip. */
export function canSplitAt(clip: AudioClip, time: number): boolean {
  return time > clip.start + EPS && time < clip.start + clip.duration - EPS;
}

/** Where a copy of `clip` goes: right after it, moved past any clip of the track in the way. */
export function duplicateStart(track: ArrangementTrack, clip: AudioClip): number {
  const others = track.clips
    .filter((c) => c.id !== clip.id)
    .map((c) => ({ s: c.start ?? 0, e: (c.start ?? 0) + (c.duration ?? 0) }))
    .sort((a, b) => a.s - b.s);
  let at = clip.start + clip.duration;
  for (const o of others) {
    if (at < o.e - 1e-6 && at + clip.duration > o.s + 1e-6) at = o.e;
  }
  return at;
}

function newClipId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Split at playhead, delete, duplicate, clip gain, for the selected clip. */
export function ClipTools() {
  const { arrangement, selectedTrackId } = useDaw();
  const tracks = useArrangementTracks(arrangement);
  const { currentTime } = useCurrentTime();
  const { isPlaying } = useIsPlaying();
  const { currentTimeRef } = usePlaybackRefs();
  const { splitClipAt } = useClipSplitting();
  const [note, setNote] = useState<string | null>(null);
  const gainTx = useRef(false);

  /** The playhead: the live position while playing, the resting cursor otherwise. */
  const liveTime = () => (isPlaying ? currentTimeRef.current : currentTime);
  const target = findTargetClip(tracks, selectedTrackId, currentTime);
  const canSplit = !!target && (isPlaying || canSplitAt(target.clip, currentTime));

  const resolve = () => findTargetClip(arrangement.getTracks(), selectedTrackId, liveTime());

  const split = (): boolean => {
    const t = resolve();
    const time = liveTime();
    if (!t || !canSplitAt(t.clip, time)) {
      setNote("Put the playhead inside a clip to split it.");
      return false;
    }
    const ok = splitClipAt(t.trackId, t.clip.id, time);
    setNote(ok ? null : "That clip could not be split there.");
    return ok;
  };

  const remove = (): boolean => {
    const t = resolve();
    if (!t) return false;
    arrangement.removeClip(t.trackId, t.clip.id);
    setNote(null);
    return true;
  };

  const duplicate = (): boolean => {
    const t = resolve();
    if (!t) return false;
    const track = arrangement.getTracks().find((x) => x.id === t.trackId);
    if (!track) return false;
    const copy: AudioClip = {
      ...t.clip,
      id: newClipId(),
      start: duplicateStart(track, t.clip),
      startTick: undefined, // startTick wins over start when present
    };
    try {
      arrangement.addClip(t.trackId, copy, { undoable: true });
      setNote(null);
      return true;
    } catch (e) {
      setNote(e instanceof Error ? e.message : "The clip could not be duplicated.");
      return false;
    }
  };

  const setGain = (gain: number) => {
    if (!target) return;
    const { trackId } = target;
    const clipId = target.clip.id;
    arrangement.updateTrack(trackId, (tr) => ({
      ...tr,
      clips: tr.clips.map((c) => (c.id === clipId ? { ...c, gain } : c)),
    }));
  };

  // A drag of the slider is one undo step.
  const beginGain = () => {
    if (!gainTx.current && !arrangement.inTransaction) {
      arrangement.beginTransaction();
      gainTx.current = true;
    }
  };
  const endGain = useCallback(() => {
    if (gainTx.current) {
      gainTx.current = false;
      arrangement.commitTransaction();
    }
  }, [arrangement]);
  useEffect(() => endGain, [endGain]);

  // Delete / Backspace remove the clip, Ctrl+D (Cmd+D) duplicates it. Split on S
  // is the library's own KeyboardShortcuts (clipSplitting), not repeated here.
  const actions = useRef({ remove, duplicate });
  actions.current = { remove, duplicate };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // Keys inside an open dialog or menu (the project list, a confirm) are not for the timeline.
      if (el?.closest?.('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]')) return;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
      if ((e.key === "Delete" || e.key === "Backspace") && plain) {
        if (actions.current.remove()) e.preventDefault();
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "d") {
        // Ctrl+D is "bookmark" in a browser: take it only when there is a clip.
        if (actions.current.duplicate()) e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const gain = target?.clip.gain ?? 1;
  return (
    <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Clip tools">
      <Button variant="outline" size="sm" disabled={!canSplit} onClick={split} title="Split at the playhead (S)">
        Split
      </Button>
      <Button variant="outline" size="sm" disabled={!target} onClick={duplicate} title="Duplicate (Ctrl+D)">
        Duplicate
      </Button>
      <Button variant="outline" size="sm" disabled={!target} onClick={remove} title="Delete the clip (Delete)">
        Delete
      </Button>
      <label className="flex items-center gap-2 text-sm">
        Clip gain
        <input
          type="range"
          min={0}
          max={2}
          step={0.01}
          value={gain}
          disabled={!target}
          aria-label="Clip gain"
          onPointerDown={beginGain}
          onPointerUp={endGain}
          onPointerCancel={endGain}
          onBlur={endGain}
          onKeyUp={endGain}
          onChange={(e) => setGain(Number(e.target.value))}
        />
        <span className="w-12 tabular-nums text-muted-foreground">{Math.round(gain * 100)}%</span>
      </label>
      <span className="text-xs text-muted-foreground">
        {note ?? (target ? (target.clip.name ?? "Clip") : "No clip at the playhead")}
      </span>
    </div>
  );
}
