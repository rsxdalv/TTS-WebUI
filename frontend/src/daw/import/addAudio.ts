// Unit 20 (file import) owns this file. STUB from wave 0: the exported names and signatures are the contract.
import type { DawContextValue } from "../context";

/** Upload each file to the current project (api.uploadAudio), decode, and add one new track per file (arrangement.addTrack, undoable). Reports failures per file. */
export function addAudioFiles(daw: DawContextValue, files: File[]): Promise<void> { throw new Error("DAW unit 20: not implemented"); }
/** Fetch a URL (for example a History file), then as addAudioFiles. */
export function addAudioUrl(daw: DawContextValue, url: string, name?: string): Promise<void> { throw new Error("DAW unit 20: not implemented"); }
