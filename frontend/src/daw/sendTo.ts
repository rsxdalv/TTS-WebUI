// Unit 24 (Send to DAW) owns this file.
import router from "@/shims/router";
import type { PendingAudio } from "./types";

/** sessionStorage key of the queue; the page empties it with takePendingAudio(). */
export const PENDING_KEY = "tts-webui.daw.pending";

/** Where the DAW page lives. */
export const DAW_PATH = "/tools/daw";

/** The queue as stored; anything that is not a list of {url: string, name?: string} is dropped. */
function readQueue(): PendingAudio[] {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: PendingAudio[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const { url, name } = item as { url?: unknown; name?: unknown };
      if (typeof url !== "string" || url === "") continue;
      out.push(typeof name === "string" && name !== "" ? { url, name } : { url });
    }
    return out;
  } catch {
    return [];
  }
}

/** A readable clip name from a file URL: its last path segment, decoded, without the query. */
export function nameFromUrl(url: string): string | undefined {
  const last = url.split(/[?#]/)[0].split("/").filter(Boolean).pop();
  if (!last) return undefined;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** "Send to DAW": remember the audio (sessionStorage "tts-webui.daw.pending") and go to /tools/daw. Same shape as the other sendTo functions (called with the file URL). Several sends queue up. */
export function sendToDaw(url: string, name?: string): void {
  if (!url) return;
  const entry: PendingAudio = { url };
  const label = name || nameFromUrl(url);
  if (label) entry.name = label;
  try {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify([...readQueue(), entry]));
  } catch {
    // Storage refused (private mode, quota): the page still opens, with nothing queued.
  }
  router.push(DAW_PATH);
}

/** Called by the page on load: returns and clears what sendToDaw stored. */
export function takePendingAudio(): PendingAudio[] {
  const queue = readQueue();
  try {
    window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // nothing to clear
  }
  return queue;
}
