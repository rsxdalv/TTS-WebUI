// Unit 10 (autosave) owns this file. STUB from wave 0: the exported names and signatures are the contract.
import type { ProjectMeta } from "./types";

export type SaveStatus = Pick<ProjectMeta, "dirty" | "saving" | "savedAt" | "saveError">;

/**
 * Inside the DAW page: saves getDocument() through the API shortly after the
 * project goes dirty (debounced, one save at a time, retry on failure), and on
 * saveNow(). Detects arrangement changes with arrangement.subscribe. Updates
 * project meta through useDaw().setSaveState.
 */
export function useAutosave(options?: { delayMs?: number }): { saveNow(): Promise<void> } { throw new Error("DAW unit 10: not implemented"); }
/** localStorage "tts-webui.daw.last": the project the page reopens. */
export function readLastProjectId(): string | null { throw new Error("DAW unit 10: not implemented"); }
export function writeLastProjectId(id: string): void { throw new Error("DAW unit 10: not implemented"); }
