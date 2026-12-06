/**
 * The DAW's shared types. CONTRACT FILE (wave 0): nobody edits it in wave 1;
 * a fork that finds it wrong reports it. Mirrors what the Go side stores
 * (core/internal/daw): the Go packages treat the document as opaque JSON apart
 * from the fields marked "Go reads".
 *
 * All times are seconds, as in @waveform-playlist.
 */

export const PROJECT_VERSION = 1 as const;

export type FadeType = "linear" | "logarithmic" | "sCurve" | "exponential";
export interface Fade {
  duration: number;
  type: FadeType;
}

/**
 * One effect. `type` is the library's effect name for useDynamicEffects
 * (e.g. "reverb"); `params` are its numeric settings, keyed by the library's
 * parameter names. Unit 18 owns the list of types and what params mean.
 */
export interface EffectDescriptor {
  id: string;
  type: string;
  enabled: boolean;
  params: Record<string, number>;
}

export interface DocClip {
  id: string;
  /** File name inside the project's audio/ folder (Go reads: must pass ValidAudioRef). */
  audioRef: string;
  name: string;
  /** Where the clip starts on the timeline. */
  start: number;
  /** Offset into the source audio where the clip's content starts. */
  offset: number;
  duration: number;
  /** Linear gain, 1 = unchanged. */
  gain: number;
  fadeIn?: Fade;
  fadeOut?: Fade;
}

export interface DocTrack {
  id: string;
  name: string;
  /** Linear, 1 = unchanged. */
  volume: number;
  /** -1 (left) .. 1 (right). */
  pan: number;
  muted: boolean;
  soloed: boolean;
  effects: EffectDescriptor[];
  clips: DocClip[];
}

/** The project document: data/daw/projects/<id>/project.json. */
export interface ProjectDoc {
  /** Go reads: must be 1. */
  version: typeof PROJECT_VERSION;
  /** Go reads: must equal the id in the URL (ValidProjectID: ^[a-z0-9][a-z0-9-]{0,63}$). */
  id: string;
  /** Go reads. */
  name: string;
  /** Hz of the playback and export context (48000 unless the browser says otherwise). */
  sampleRate: number;
  master: { volume: number; effects: EffectDescriptor[] };
  /** Go reads (count and clip ends, for the list). */
  tracks: DocTrack[];
}

// ---- HTTP API (core/react_ui_backend/daw.go) ----

export interface ProjectSummary {
  id: string;
  name: string;
  /** ISO 8601. */
  updatedAt: string;
  tracks: number;
  /** End of the last clip, seconds. */
  duration: number;
}
export interface SaveProjectResponse {
  id: string;
  updatedAt: string;
}
export interface UploadedAudio {
  /** Use as DocClip.audioRef. */
  audioRef: string;
  /** The file name the browser sent. */
  name: string;
  size: number;
}
/** The "meta" part of POST /api/daw/export. */
export interface ExportMeta {
  name: string;
  projectId: string;
  duration: number;
  sampleRate: number;
}
export interface ExportResponse {
  /** Folder name in outputs/ ("2026-12-06_05-30-00__daw__my_song"). */
  dir: string;
}
export interface DawApiErrorBody {
  error: string;
}

// ---- Editor state shared by the panels (see context.ts) ----

export interface ProjectMeta {
  /** Always set: a new project gets a client-made id (newProjectId() in api.ts); the server creates the folder on the first save or upload. */
  id: string;
  name: string;
  /** Changed since the last successful save. */
  dirty: boolean;
  /** ISO time of the last successful save, null for a project never saved. */
  savedAt: string | null;
  saving: boolean;
  /** Message of the last failed save, null when fine. */
  saveError: string | null;
}

/** One file waiting to be opened in the DAW (Send to DAW; see sendTo.ts). */
export interface PendingAudio {
  url: string;
  name?: string;
}
