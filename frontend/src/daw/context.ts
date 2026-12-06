import { createContext, useContext } from "react";
import type { useArrangement } from "@waveform-playlist/browser";
import type { useDynamicEffects } from "@waveform-playlist/browser/tone";
import type { ProjectDoc, ProjectMeta } from "./types";

/** The library's arrangement (tracks, clips, mixer, undo). */
export type Arrangement = ReturnType<typeof useArrangement>;
/** The library's master-effects handle (addEffect, masterEffects, createOfflineEffectsFunction...). */
export type EffectsHandle = ReturnType<typeof useDynamicEffects>;

/**
 * What every panel reads with useDaw(). CONTRACT FILE (wave 0). Provided by
 * DawProvider (unit 12), which sits INSIDE the library's WebAudioProvider.
 * Panels use the library's own hooks for playback (usePlaybackControls,
 * useClipSplitting, useSelectedTrackId ...) and this context for the rest.
 */
export interface DawContextValue {
  arrangement: Arrangement;
  effects: EffectsHandle;
  project: ProjectMeta;
  /** Rename; marks dirty. */
  setName(name: string): void;
  /** Used by useAutosave (unit 10) to publish the save state into `project`. */
  setSaveState(patch: Partial<Pick<ProjectMeta, "dirty" | "saving" | "savedAt" | "saveError">>): void;
  /** Call after any change the arrangement does not report itself (effects, master volume, name). */
  markDirty(): void;
  /** Master volume, 0..1.5 linear; the doc's master.volume. DawProvider wires it to the library. */
  master: { volume: number; setVolume(v: number): void };
  /**
   * Save the open project now (autosave's saveNow). Resolves when the save is done;
   * rejects with the reason when it failed (the reason is also in project.saveError).
   * Await it before loadDocument / newProject: a project switch drops the old project's pending save.
   */
  saveNow(): Promise<void>;
  /** The whole project as a document (tracks from unit 9, master and effects from unit 18's bridge). */
  getDocument(): ProjectDoc;
  /** Replace everything with this document (Open, New): loads clips by URL from the API. */
  loadDocument(doc: ProjectDoc): void;
  /** Start an empty project with a fresh id. */
  newProject(): void;
  /** Id of the track clips are added to / selected in the UI, or null. */
  selectedTrackId: string | null;
}

export const DawContext = createContext<DawContextValue | null>(null);

export function useDaw(): DawContextValue {
  const v = useContext(DawContext);
  if (!v) throw new Error("useDaw() outside the DAW page");
  return v;
}
