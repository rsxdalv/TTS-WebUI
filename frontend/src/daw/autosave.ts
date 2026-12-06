// Unit 10 (autosave) owns this file. The exported names and signatures are the contract from wave 0.
import { useCallback, useEffect, useRef } from "react";
import { saveProject } from "./api";
import { useDaw } from "./context";
import { countUnsavedClips } from "./project/serialize";
import type { ProjectMeta } from "./types";

/** What the person sees when a save left clips out because their audio is not in the project. */
export function unsavedClipsMessage(n: number): string {
  return n === 1
    ? "Saved, but 1 clip is not in the saved project yet (its audio is still uploading or the upload failed)."
    : `Saved, but ${n} clips are not in the saved project yet (their audio is still uploading or an upload failed).`;
}

export type SaveStatus = Pick<ProjectMeta, "dirty" | "saving" | "savedAt" | "saveError">;

/** Quiet time after the last change before a save starts. */
const DEFAULT_DELAY_MS = 1500;
/** First wait before retrying a failed save; doubles per failure up to the maximum. */
const RETRY_MS = 5000;
const MAX_RETRY_MS = 30000;
/**
 * Loading a document into the arrangement reports changes of its own. They are
 * not edits, so notifications this soon after the page or a project starts are
 * ignored (markDirty from the panels is not).
 */
const SETTLE_MS = 1000;

/**
 * The arrangement's change kinds that are not edits of the document: a whole
 * set loaded (setTracks), audio arriving later (`load`, which can come many
 * seconds after a project opens), recomputed positions, a take's start/stop
 * and a change of the undo history alone. Undo and redo (`restore`,
 * `restoreMix`) are edits.
 */
const NOT_SAVABLE: ReadonlySet<string> = new Set(["set", "load", "recompute", "recording", "history"]);

/** Whether an arrangement change should start a save. An unknown or missing kind does (saving too often is the safe side). */
export function isSavableChange(type: string | undefined): boolean {
  return type === undefined || !NOT_SAVABLE.has(type);
}

// ---- the timing logic, free of React so it can be tested with fake timers ----

export interface SaverOptions {
  delayMs: number;
  retryMs?: number;
  maxRetryMs?: number;
  /** Does one save. Throws when it fails. */
  save(): Promise<void>;
  /** A save is about to run. */
  onStart(): void;
  /** A save finished; `changedMeanwhile` is true when another change arrived during it (a new save is queued). */
  onSaved(changedMeanwhile: boolean): void;
  /** A save failed; the saver retries by itself (slower each time) while the change is unsaved. */
  onError(message: string): void;
}

export interface Saver {
  /** Something changed: save after the quiet time. */
  change(): void;
  /** Save now (after a running save, if any) and resolve when nothing is left to save or the save failed. */
  flush(): Promise<void>;
  /** Nothing runs afterwards and no callback fires. A save in flight finishes unreported. */
  dispose(): void;
  readonly pending: boolean;
  readonly running: boolean;
}

export function createSaver(o: SaverOptions): Saver {
  const retryMs = o.retryMs ?? RETRY_MS;
  const maxRetryMs = o.maxRetryMs ?? MAX_RETRY_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;
  let pending = false; // a change that no finished save covers
  let failures = 0;
  let disposed = false;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const schedule = (ms: number) => {
    if (disposed) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, ms);
  };

  const run = (): Promise<void> => {
    clearTimer();
    if (disposed) return Promise.resolve();
    if (inFlight) return inFlight; // its end queues the next save if something changed
    if (!pending) return Promise.resolve();
    pending = false; // a change from here on sets it again
    o.onStart();
    inFlight = (async () => {
      try {
        await o.save();
        if (disposed) return;
        failures = 0;
        o.onSaved(pending);
        if (pending) schedule(o.delayMs);
      } catch (e) {
        if (disposed) return;
        pending = true;
        failures += 1;
        o.onError(e instanceof Error && e.message ? e.message : "The save failed");
        schedule(Math.min(maxRetryMs, retryMs * 2 ** (failures - 1)));
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  };

  return {
    change() {
      if (disposed) return;
      pending = true;
      if (!inFlight) schedule(o.delayMs);
    },
    async flush() {
      clearTimer();
      if (inFlight) await inFlight;
      if (disposed || !pending) return;
      await run();
    },
    dispose() {
      disposed = true;
      clearTimer();
    },
    get pending() {
      return pending;
    },
    get running() {
      return inFlight !== null;
    },
  };
}

// ---- the hook ----

/**
 * Inside the DAW page: saves getDocument() through the API shortly after the
 * project goes dirty (debounced, one save at a time, retry on failure), and on
 * saveNow(). Detects arrangement changes with arrangement.subscribe. Updates
 * project meta through useDaw().setSaveState.
 *
 * Also saves when the tab is hidden or the page is left, and when the page
 * unmounts (a best effort: the request may not finish during unload). A project
 * switch (Open, New) drops the saver of the old project, so whoever switches
 * should `await saveNow()` first.
 */
export function useAutosave(options?: { delayMs?: number }): { saveNow(): Promise<void> } {
  const daw = useDaw();
  const dawRef = useRef(daw);
  dawRef.current = daw;
  const delayMs = options?.delayMs ?? DEFAULT_DELAY_MS;
  const projectId = daw.project.id;
  const saverRef = useRef<Saver | null>(null);

  useEffect(() => {
    // What the server holds for this project, to skip a save that would repeat it.
    let lastSaved: string | null = null;
    let lastSavedAt: string | null = null;
    let leftOut = 0;
    const startedAt = Date.now();
    const saver = createSaver({
      delayMs,
      async save() {
        const doc = dawRef.current.getDocument();
        const snapshot = JSON.stringify(doc);
        // Clips whose audio is not in the project (upload running or failed) are not in `doc`.
        leftOut = countUnsavedClips(dawRef.current.arrangement);
        if (snapshot === lastSaved) return;
        const res = await saveProject(doc);
        lastSaved = snapshot;
        lastSavedAt = res.updatedAt;
      },
      onStart: () => dawRef.current.setSaveState({ saving: true, saveError: null }),
      onSaved(changedMeanwhile) {
        const patch: Partial<SaveStatus> = {
          saving: false,
          dirty: changedMeanwhile || leftOut > 0,
          saveError: leftOut > 0 ? unsavedClipsMessage(leftOut) : null,
        };
        if (lastSavedAt !== null) patch.savedAt = lastSavedAt;
        dawRef.current.setSaveState(patch);
      },
      onError: (message) => dawRef.current.setSaveState({ saving: false, dirty: true, saveError: message }),
    });
    saverRef.current = saver;

    // Edits the arrangement reports (clips, tracks, mixer, undo).
    const unsubscribe = dawRef.current.arrangement.subscribe((change) => {
      if (Date.now() - startedAt < SETTLE_MS) return;
      if (!isSavableChange(change?.type)) return;
      saver.change();
      if (!dawRef.current.project.dirty) dawRef.current.setSaveState({ dirty: true });
    });
    // Changes the arrangement does not report arrive as project.dirty = true (markDirty).
    if (dawRef.current.project.dirty) saver.change();

    const onHide = () => {
      if (document.visibilityState === "hidden") void saver.flush();
    };
    const onPageHide = () => void saver.flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      if (typeof unsubscribe === "function") unsubscribe();
      if (saverRef.current === saver) saverRef.current = null;
      // Last try for an unmount; a project switch has the new project's data in
      // getDocument by now, which is why switchers save first.
      if (saver.pending && dawRef.current.project.id === projectId) void saver.flush().finally(() => saver.dispose());
      else saver.dispose();
    };
  }, [projectId, delayMs]);

  // markDirty() flips project.dirty: start the quiet time. After a failed save
  // (saveError set) the saver's own, slower retry timer runs; do not reset it.
  const { dirty, saving, saveError, name } = daw.project;
  useEffect(() => {
    if (dirty && !saving && !saveError) saverRef.current?.change();
  }, [dirty, saving, saveError, name]);

  const saveNow = useCallback(async () => {
    const saver = saverRef.current;
    if (!saver) return;
    // A save of an unchanged document is skipped inside save(); mark it so a manual save always checks.
    saver.change();
    await saver.flush();
  }, []);

  return { saveNow };
}

// ---- last project ----

const LAST_KEY = "tts-webui.daw.last";

/** localStorage "tts-webui.daw.last": the project the page reopens. */
export function readLastProjectId(): string | null {
  try {
    const v = globalThis.localStorage?.getItem(LAST_KEY);
    return v && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

export function writeLastProjectId(id: string): void {
  try {
    globalThis.localStorage?.setItem(LAST_KEY, id);
  } catch {
    // storage disabled or full: the page then opens a new project
  }
}
