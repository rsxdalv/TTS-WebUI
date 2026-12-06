// Unit 24 (Send to DAW) owns this file. STUB from wave 0: the exported names and signatures are the contract.
import type { PendingAudio } from "./types";

/** "Send to DAW": remember the audio (sessionStorage "tts-webui.daw.pending") and go to /tools/daw. Same shape as the other sendTo functions (called with the file URL). */
export function sendToDaw(url: string, name?: string): void { throw new Error("DAW unit 24: not implemented"); }
/** Called by the page on load: returns and clears what sendToDaw stored. */
export function takePendingAudio(): PendingAudio[] { throw new Error("DAW unit 24: not implemented"); }
