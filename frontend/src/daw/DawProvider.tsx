// Unit 12 (page shell) owns this file.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import {
  useArrangement,
  useEditorControls,
  usePlaybackControls,
  useSelectedTrackId,
} from "@waveform-playlist/browser";
import { newProjectId } from "./api";
import { useAutosave, writeLastProjectId } from "./autosave";
import { DawContext, type DawContextValue, type EffectsHandle } from "./context";
import { readEffects, writeEffects } from "./effects/bridge";
import { applyTracks, emptyProject, readTracks } from "./project/serialize";
import {
  clampMasterVolume,
  DEFAULT_PROJECT_NAME,
  DEFAULT_SAMPLE_RATE,
  isEditChange,
} from "./shellLogic";
import { PROJECT_VERSION, type ProjectDoc, type ProjectMeta } from "./types";

function freshMeta(): ProjectMeta {
  return { id: newProjectId(), name: DEFAULT_PROJECT_NAME, dirty: false, savedAt: null, saving: false, saveError: null };
}

/**
 * Runs useAutosave() (it needs useDaw(), so it sits below the provider's value) and hands its
 * saveNow to the provider through a ref, so useDaw().saveNow exists for the project bar and dialog.
 */
function AutosaveHost({ saveRef }: { saveRef: MutableRefObject<() => Promise<void>> }) {
  const { saveNow } = useAutosave();
  useEffect(() => {
    saveRef.current = saveNow;
    return () => {
      saveRef.current = async () => {};
    };
  }, [saveNow, saveRef]);
  return null;
}

/**
 * Builds the DawContextValue (context.ts). Sits INSIDE the library's
 * WebAudioProvider. `effects` is the handle DawPage made for the provider's
 * `effects` prop (it has to exist above the provider, so it comes in as a prop).
 */
export function DawProvider({ children, effects }: { children: ReactNode; effects: EffectsHandle }) {
  const arrangement = useArrangement();
  const { setMasterVolume, setSelectedTrackId } = useEditorControls();
  const { stop } = usePlaybackControls();
  const { selectedTrackId } = useSelectedTrackId();

  // Meta, master volume and the effects handle are also kept in refs, so getDocument() and the
  // callbacks below read the latest values when autosave or an event handler calls them.
  const [project, setProject] = useState<ProjectMeta>(freshMeta);
  const projectRef = useRef(project);
  const [volume, setVolumeState] = useState(1);
  const volumeRef = useRef(1);
  const effectsRef = useRef(effects);
  effectsRef.current = effects;
  const sampleRateRef = useRef(DEFAULT_SAMPLE_RATE);
  /** True while a document is being applied: the changes it makes are not edits. */
  const applyingRef = useRef(false);
  const stopRef = useRef(stop);
  stopRef.current = stop;
  const selectRef = useRef(setSelectedTrackId);
  selectRef.current = setSelectedTrackId;

  const updateMeta = useCallback((patch: Partial<ProjectMeta>) => {
    projectRef.current = { ...projectRef.current, ...patch };
    setProject(projectRef.current);
  }, []);

  const setVolume = useCallback((v: number) => {
    const next = clampMasterVolume(v);
    volumeRef.current = next;
    setVolumeState(next);
  }, []);

  // Library master volume follows the state.
  useEffect(() => {
    try {
      setMasterVolume(volume);
    } catch (e) {
      console.warn("DAW: master volume was refused", e);
    }
  }, [volume, setMasterVolume]);

  const markDirty = useCallback(() => {
    if (applyingRef.current) return;
    updateMeta({ dirty: true });
  }, [updateMeta]);

  // Edits the library reports (clips, mixer, undo) make the project dirty.
  useEffect(
    () =>
      arrangement.subscribe((change) => {
        if (applyingRef.current || !isEditChange(change.type)) return;
        updateMeta({ dirty: true });
      }),
    [arrangement, updateMeta],
  );

  const apply = useCallback(
    (doc: ProjectDoc, savedAt: string | null) => {
      try {
        stopRef.current();
      } catch {
        /* nothing playing */
      }
      applyingRef.current = true;
      try {
        sampleRateRef.current = doc.sampleRate > 0 ? doc.sampleRate : DEFAULT_SAMPLE_RATE;
        applyTracks(arrangement, doc);
        writeEffects(effectsRef.current, doc.master?.effects ?? []);
        setVolume(doc.master?.volume);
        try {
          selectRef.current(null);
        } catch {
          /* no selection to clear */
        }
      } finally {
        applyingRef.current = false;
      }
      updateMeta({ id: doc.id, name: doc.name, dirty: false, saving: false, savedAt, saveError: null });
    },
    [arrangement, setVolume, updateMeta],
  );

  const loadDocument = useCallback(
    // The caller got the document from the server, so what is on screen equals what is stored.
    (doc: ProjectDoc) => apply(doc, new Date().toISOString()),
    [apply],
  );

  const newProject = useCallback(
    () => apply(emptyProject(newProjectId(), DEFAULT_PROJECT_NAME, sampleRateRef.current), null),
    [apply],
  );

  const getDocument = useCallback(
    (): ProjectDoc => ({
      version: PROJECT_VERSION,
      id: projectRef.current.id,
      name: projectRef.current.name,
      sampleRate: sampleRateRef.current,
      master: { volume: volumeRef.current, effects: readEffects(effectsRef.current) },
      tracks: readTracks(arrangement),
    }),
    [arrangement],
  );

  // autosave's saveNow never rejects (it records the failure in project.saveError): turn that into a rejection.
  const saveRef = useRef<() => Promise<void>>(async () => {});
  const saveNow = useCallback(async () => {
    await saveRef.current();
    const failed = projectRef.current.saveError;
    if (failed) throw new Error(failed);
  }, []);

  const setName = useCallback((name: string) => updateMeta({ name, dirty: true }), [updateMeta]);
  const setSaveState = useCallback<DawContextValue["setSaveState"]>((patch) => updateMeta(patch), [updateMeta]);
  const setMaster = useCallback(
    (v: number) => {
      setVolume(v);
      markDirty();
    },
    [setVolume, markDirty],
  );

  // The page reopens the project it was on. Only a project that exists on the server counts
  // (opened or saved): the empty one made on mount must not overwrite the stored id before
  // DawPage has read it (its effect runs after this provider's).
  const onServer = project.savedAt !== null;
  useEffect(() => {
    if (!onServer) return;
    try {
      writeLastProjectId(project.id);
    } catch {
      /* storage unavailable */
    }
  }, [project.id, onServer]);

  // Closing the tab with unsaved changes.
  useEffect(() => {
    if (!project.dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [project.dirty]);

  // Leaving the page stops the sound (the library's provider disposes its engine itself).
  useEffect(
    () => () => {
      try {
        stopRef.current();
      } catch {
        /* engine already gone */
      }
    },
    [],
  );

  const value = useMemo<DawContextValue>(
    () => ({
      arrangement,
      effects,
      project,
      setName,
      setSaveState,
      markDirty,
      master: { volume, setVolume: setMaster },
      saveNow,
      getDocument,
      loadDocument,
      newProject,
      selectedTrackId,
    }),
    [arrangement, effects, project, setName, setSaveState, markDirty, volume, setMaster, saveNow, getDocument, loadDocument, newProject, selectedTrackId],
  );

  return (
    <DawContext.Provider value={value}>
      <AutosaveHost saveRef={saveRef} />
      {children}
    </DawContext.Provider>
  );
}
