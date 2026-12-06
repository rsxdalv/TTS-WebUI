/**
 * The audio.cpp "process" tasks: voice conversion (vc) and stem separation (sep). Audio goes in, audio goes
 * out. The contract with the Go side (core/internal/platform/audiocpp/handler.go, route `process`):
 *
 *   POST /api/go-data/audiocpp/process
 *     {model, audio, reference?, reference_text?, options?}
 *     audio: the input as a WAV, base64 (vc: the speech to convert; sep: the mix)
 *     reference: vc only, a WAV of the target voice
 *   -> {folder, model, task, seconds, files: [{name, wav, seconds}]}
 *     (vc: one file, "converted"; sep: one per stem: vocals, drums, bass, other ...)
 *
 * `status` lists a model of these tasks with `task` "vc" or "sep", its `options` and, for vc, `needs_reference`.
 */
import { goSendJson } from "./goData";

export const PROCESS_URL = "/api/go-data/audiocpp/process";
export const CANCEL_URL = "/api/go-data/audiocpp/cancel";
export const STATUS_URL = "/api/go-data/audiocpp/status";

export type ProcessTask = "vc" | "sep";

/** A request option of a model, as audio.cpp's spec lists it. */
export type ProcessOption = {
  name: string;
  type: "int" | "float" | "bool" | "string" | "enum";
  description?: string;
  required?: boolean;
  default?: number | boolean | string;
  min?: number;
  max?: number;
  values?: string[];
};

/** What the page needs of a model of `status` (the page's own type: it does not depend on the TTS page's). */
export type ProcessModel = {
  id: string;
  name: string;
  installed: boolean;
  task?: string;
  size_mb?: number;
  license?: string;
  /** vc: the model cannot convert without a clip of the target voice. */
  needs_reference?: boolean;
  /** "optional" or "required" when the model takes the transcript of the reference clip. */
  reference_text?: string;
  options?: ProcessOption[] | null;
};

export type ProcessStatus = {
  supported: boolean;
  ready: boolean;
  detail: string;
  version: string;
  row?: string;
  models: ProcessModel[] | null;
  server: { running: boolean; busy: boolean; models: string[] | null };
};

export type ProcessFile = { name: string; wav: string; seconds: number };
export type ProcessResult = { folder: string; model: string; task: string; seconds: number; files: ProcessFile[] };

export const isProcessTask = (t: string | undefined): t is ProcessTask => t === "vc" || t === "sep";

/** The installed models that convert or separate, by task then name. */
export const processModels = (models: ProcessModel[] | null | undefined): ProcessModel[] =>
  (models ?? [])
    .filter((m) => m.installed && isProcessTask(m.task))
    .sort((a, b) => (a.task === b.task ? a.name.localeCompare(b.name) : a.task === "vc" ? -1 : 1));

export const taskLabel = (t: string | undefined): string =>
  t === "vc" ? "voice conversion" : t === "sep" ? "stem separation" : "audio";

/** The value of an option as it goes to the server, or undefined when the field was left alone. */
export const optionValue = (
  o: ProcessOption,
  v: string | boolean | undefined
): number | boolean | string | undefined => {
  if (v === undefined) return undefined;
  if (o.type === "bool") return typeof v === "boolean" ? v : undefined;
  if (typeof v !== "string" || v.trim() === "") return undefined;
  if (o.type === "int" || o.type === "float") {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return v;
};

/** The options the user changed, as the request carries them. */
export const changedOptions = (
  model: ProcessModel,
  values: Record<string, string | boolean>
): Record<string, number | boolean | string> => {
  const out: Record<string, number | boolean | string> = {};
  for (const o of model.options ?? []) {
    const v = optionValue(o, values[o.name]);
    if (v !== undefined) out[o.name] = v;
  }
  return out;
};

/** Options of a kind a browser cannot fill (a path on the server's disk): the server refuses them, so the page does not show them. */
const SERVER_SIDE_TYPES = ["path", "audio_path", "path_list", "string_list"];
export const shownOptions = (model: ProcessModel) =>
  (model.options ?? []).filter((o) => !SERVER_SIDE_TYPES.includes(o.type as string) && !o.name.endsWith("_file"));

/** Required options with neither a value nor a default of the spec: the request would be refused. */
export const missingRequired = (model: ProcessModel, values: Record<string, string | boolean>): string[] =>
  shownOptions(model)
    .filter((o) => o.required && optionValue(o, values[o.name]) === undefined && (o.default === undefined || o.default === ""))
    .map((o) => o.name);

export type ProcessInput = {
  model: ProcessModel;
  /** The input WAV, base64. */
  audio: string;
  /** vc: the target voice, a WAV, base64. */
  reference?: string;
  referenceText?: string;
  options?: Record<string, string | boolean>;
};

/** The body of POST process. A reference goes only to a model that needs one, its transcript only to one that takes it. */
export const buildProcessBody = (i: ProcessInput): Record<string, unknown> => {
  const body: Record<string, unknown> = { model: i.model.id, audio: i.audio };
  if (i.model.task === "vc" && i.reference && i.model.needs_reference) {
    body.reference = i.reference;
    const t = (i.referenceText ?? "").trim();
    if (t && i.model.reference_text) body.reference_text = t;
  }
  const options = changedOptions(i.model, i.options ?? {});
  if (Object.keys(options).length > 0) body.options = options;
  return body;
};

/** The answer of POST process, with the holes a Go nil makes (null files) filled in. */
export const normalizeResult = (raw: Partial<ProcessResult> | null | undefined): ProcessResult => {
  const files = (raw?.files ?? []).map((f) => ({ name: f.name ?? "", wav: f.wav ?? "", seconds: f.seconds ?? 0 }));
  return {
    folder: raw?.folder ?? "",
    model: raw?.model ?? "",
    task: raw?.task ?? "",
    seconds: raw?.seconds ?? files.reduce((m, f) => Math.max(m, f.seconds), 0),
    files,
  };
};

/** Runs one conversion or separation; a refusal (HTTP 4xx/5xx) is an Error with the server's message. */
export const runProcess = (body: Record<string, unknown>): Promise<ProcessResult> =>
  goSendJson<Partial<ProcessResult>>("POST", PROCESS_URL, body).then(normalizeResult);

export const cancelProcess = () =>
  goSendJson<{ cancelled: boolean; server_stopped: boolean }>("POST", CANCEL_URL, {});

/** Where a saved file plays from (the same place the speech clips of History play from). */
export const fileUrl = (wav: string): string => `/api/webui-generations/${wav}`;

const STEM_LABELS: Record<string, string> = {
  vocals: "Vocals",
  drums: "Drums",
  bass: "Bass",
  other: "Other (the rest)",
  guitar: "Guitar",
  piano: "Piano",
  converted: "Converted voice",
  instrumental: "Instrumental",
  no_vocals: "Without vocals",
  accompaniment: "Accompaniment",
};

/** A name for a result file in the list: known stems by their usual name, anything else as the model calls it. */
export const stemLabel = (name: string): string =>
  STEM_LABELS[name.toLowerCase()] ?? (name ? name.charAt(0).toUpperCase() + name.slice(1).replace(/[_-]+/g, " ") : "Result");

/** What a download is called: model, then the stem. */
export const downloadName = (r: ProcessResult, f: ProcessFile): string =>
  `${r.model || "audiocpp"}_${f.name || "result"}.wav`.replace(/[^\w.-]+/g, "_");

/** The one-line note under a finished run: how many files, how long, where they went. */
export const resultSummary = (r: ProcessResult): string =>
  `${r.files.length} file${r.files.length === 1 ? "" : "s"}, ${r.seconds.toFixed(1)} s, saved in ${r.folder}`;

/** The note about what was done to the input before it was sent, or "" when nothing was. */
export const inputNote = (a: { seconds: number; channels: number; rate: number; cut: boolean; passthrough: boolean }): string => {
  const what = `${a.seconds.toFixed(1)} s, ${a.channels === 1 ? "mono" : "stereo"}, ${a.rate} Hz`;
  return a.cut
    ? `The end was cut so the file fits the request: the first ${what} is used.`
    : `${what}${a.passthrough ? "" : " (decoded in the browser)"}.`;
};
