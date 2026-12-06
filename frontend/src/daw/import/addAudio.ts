// Unit 20 (file import). Audio files and URLs become one new track each: the bytes go to the
// project (api.uploadAudio), the track's clip plays them from the project's audio URL.
import { useSyncExternalStore } from "react";
import { audioTrack } from "@waveform-playlist/core";
import { toast } from "sonner";
import { DawApiError, audioUrl, uploadAudio } from "../api";
import type { Arrangement, DawContextValue } from "../context";

/** The server refuses more than this (daw.MaxAudioBytes, 512 MiB); say so before sending. */
export const MAX_IMPORT_BYTES = 512 * 1024 * 1024;
/** How long to wait for the library to decode a new source before leaving it to load on its own. */
const LOAD_WAIT_MS = 120_000;

/** Extensions the server accepts (daw.ValidAudioRef). */
export const IMPORT_EXTENSIONS = ["wav", "mp3", "ogg", "flac", "m4a", "opus", "webm"] as const;

const MIME_EXTENSION: Record<string, string> = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/vnd.wave": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/x-flac": "flac",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/opus": "opus",
  "audio/webm": "webm",
};

export interface ImportOptions {
  /** Where the new clips start, seconds. Default 0 (the buttons pass the playhead). */
  at?: number;
}

export type FileCheck = { ok: true; filename: string; trackName: string } | { ok: false; error: string };

function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 && i < name.length - 1 ? name.slice(i + 1).toLowerCase() : "";
}

/** Whether a file can be imported, and the file name to send (with an extension the server accepts). */
export function checkImportFile(name: string, mime: string, size: number): FileCheck {
  const base = name.replace(/^.*[\\/]/, "").trim() || "audio";
  let ext = extensionOf(base);
  let filename = base;
  if (!(IMPORT_EXTENSIONS as readonly string[]).includes(ext)) {
    const fromMime = MIME_EXTENSION[mime.toLowerCase().split(";")[0].trim()];
    if (!fromMime) {
      return {
        ok: false,
        error: `${ext ? "." + ext : "this file type"} is not supported. Use ${IMPORT_EXTENSIONS.join(", ")}.`,
      };
    }
    ext = fromMime;
    filename = `${base}.${ext}`;
  }
  if (size <= 0) return { ok: false, error: "the file is empty." };
  if (size > MAX_IMPORT_BYTES) {
    return { ok: false, error: `the file is ${(size / 1048576).toFixed(0)} MB; the limit is ${MAX_IMPORT_BYTES / 1048576} MB.` };
  }
  const trackName = filename.replace(/\.[^.]+$/, "") || filename;
  return { ok: true, filename, trackName };
}

// ---- busy state, shared by the button and the drop overlay ----

let inFlight = 0;
const busyListeners = new Set<() => void>();
function setInFlight(n: number) {
  inFlight = n;
  busyListeners.forEach((l) => l());
}
/** True while files are being uploaded or decoded. */
export function useImportBusy(): boolean {
  return useSyncExternalStore(
    (l) => {
      busyListeners.add(l);
      return () => busyListeners.delete(l);
    },
    () => inFlight > 0,
    () => false,
  );
}

// ---- waiting for the library to decode a source ----

type SourcesSource = Pick<Arrangement["sources"], "subscribe" | "getSnapshot">;
export type SourceOutcome = { status: "loaded" } | { status: "failed"; error: string } | { status: "pending" };

/** Resolves when the source named `src` is loaded or failed; `pending` after `timeoutMs`. */
export function waitForSource(sources: SourcesSource, src: string, timeoutMs = LOAD_WAIT_MS): Promise<SourceOutcome> {
  return new Promise((resolve) => {
    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = (r: SourceOutcome) => {
      if (done) return;
      done = true;
      unsubscribe?.();
      if (timer) clearTimeout(timer);
      resolve(r);
    };
    const look = (v: { sources: ReadonlyMap<unknown, { status: string; error?: Error }> }) => {
      const s = v.sources.get(src);
      if (s?.status === "loaded") finish({ status: "loaded" });
      else if (s?.status === "failed") finish({ status: "failed", error: s.error?.message || "the browser could not decode it" });
    };
    unsubscribe = sources.subscribe(look);
    look(sources.getSnapshot());
    if (!done) timer = setTimeout(() => finish({ status: "pending" }), timeoutMs);
  });
}

// ---- importing ----

function describe(e: unknown): string {
  if (e instanceof DawApiError) return e.status === 413 ? "the server says the file is too large." : e.message;
  return e instanceof Error ? e.message : String(e);
}

/** One file: upload, add a track, wait for the decode. Returns an error text, or null when added. */
async function importOne(daw: DawContextValue, file: Blob, rawName: string, at: number): Promise<string | null> {
  const check = checkImportFile(rawName, file.type, file.size);
  if (!check.ok) return check.error;
  const projectId = daw.project.id;
  let src: string;
  try {
    const up = await uploadAudio(projectId, file, check.filename);
    src = audioUrl(projectId, up.audioRef);
  } catch (e) {
    return `upload failed: ${describe(e)}`;
  }
  const track = audioTrack({ src, name: check.trackName, start: at });
  daw.arrangement.addTrack(track, { undoable: true });
  daw.markDirty();
  const outcome = await waitForSource(daw.arrangement.sources, src);
  if (outcome.status === "failed") {
    // A track that never had audio is not an edit: take it out of the undo history too.
    daw.arrangement.removeTrack(track.id, { undoable: false });
    return `could not decode it (${outcome.error}).`;
  }
  return null;
}

function startAt(opts?: ImportOptions): number {
  const at = opts?.at;
  return typeof at === "number" && Number.isFinite(at) && at > 0 ? Math.round(at * 1000) / 1000 : 0;
}

function report(added: number, failed: number) {
  if (added > 0 && failed === 0) toast.success(added === 1 ? "Added 1 track" : `Added ${added} tracks`);
  else if (added > 0) toast.message(`Added ${added} of ${added + failed} files`);
}

/** Upload each file to the current project (api.uploadAudio), decode, and add one new track per file (arrangement.addTrack, undoable). Reports failures per file. */
export async function addAudioFiles(daw: DawContextValue, files: File[], opts?: ImportOptions): Promise<void> {
  if (files.length === 0) return;
  const at = startAt(opts);
  setInFlight(inFlight + 1);
  let added = 0;
  let failed = 0;
  try {
    // One at a time: a long file is decoded in memory, and the order of the tracks stays the order picked.
    for (const file of files) {
      let error: string | null;
      try {
        error = await importOne(daw, file, file.name, at);
      } catch (e) {
        error = describe(e);
      }
      if (error) {
        failed++;
        toast.error(`${file.name}: ${error}`);
      } else {
        added++;
      }
    }
  } finally {
    setInFlight(inFlight - 1);
  }
  report(added, failed);
}

function nameFromUrl(url: string): string {
  try {
    const last = new URL(url, window.location.href).pathname.split("/").filter(Boolean).pop() ?? "";
    return decodeURIComponent(last) || "audio";
  } catch {
    return "audio";
  }
}

/** Fetch a URL (for example a History file), then as addAudioFiles. */
export async function addAudioUrl(daw: DawContextValue, url: string, name?: string, opts?: ImportOptions): Promise<void> {
  const label = name || nameFromUrl(url);
  setInFlight(inFlight + 1);
  let error: string | null;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      error = `could not fetch it (${res.status}).`;
    } else {
      const blob = await res.blob();
      // A name without an extension (a History title) takes the one the URL or the content type gives.
      let fileName = label;
      if (!(IMPORT_EXTENSIONS as readonly string[]).includes(extensionOf(fileName))) {
        const urlExt = extensionOf(nameFromUrl(url));
        if ((IMPORT_EXTENSIONS as readonly string[]).includes(urlExt)) fileName = `${fileName}.${urlExt}`;
      }
      error = await importOne(daw, blob, fileName, startAt(opts));
    }
  } catch (e) {
    error = describe(e);
  } finally {
    setInFlight(inFlight - 1);
  }
  if (error) toast.error(`${label}: ${error}`);
  else report(1, 0);
}
