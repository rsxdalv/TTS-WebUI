import { MODEL_GROUPS, Model } from "../../data/models";
import { GenerationRaw } from "../../types/Generation";
import { enginePageHref } from "../../functions/enginePath";
import { legacyModelPage } from "../../functions/legacyModelPages";

/**
 * What a History card shows about a generation, worked out from its metadata
 * file. The files differ a lot between engines (Bark has history prompts and
 * model sizes, Chatterbox has exaggeration and device, an extension can add
 * anything), so nothing here assumes a field: the card shows a few well-known
 * ones as chips and the rest as a key/value list.
 */

/** Keys that are shown elsewhere on the card, or that only say where the files are. */
const HIDDEN_KEYS = new Set([
  "_type",
  "_version",
  "_hash_version",
  "_source",
  "text",
  "prompt",
  "date",
  "filename",
  "filename_png",
  "filename_json",
  "filename_npz",
  "folder_root",
  "api_filename",
  "image",
]);

/** The few parameters worth a chip on the card, in this order. */
const CHIP_KEYS: { keys: string[]; label: string }[] = [
  { keys: ["voice", "speaker", "speaker_id", "history_prompt"], label: "Voice" },
  { keys: ["language", "language_id"], label: "Language" },
  { keys: ["seed"], label: "Seed" },
];

export type Chip = { label: string; value: string };
export type Detail = { key: string; value: string };

/** "2026-04-07_20-08-20__chatterbox__For_better_Russ" gives "chatterbox". */
export const modelOf = (g: GenerationRaw): string => {
  if (g._type) return g._type;
  const folder = (g.folder_root ?? "").split(/[\\/]/).pop() ?? "";
  const parts = folder.split("__");
  const label = parts.length >= 3 && parts[1] ? parts[1] : "unknown";
  // The folder keeps 15 characters of the name ("audiocpp_stable"); an audio.cpp clip's metadata has the model in full.
  const model = (g as unknown as { model?: unknown }).model;
  if (label.startsWith("audiocpp_") && typeof model === "string" && model) {
    return `${label.startsWith("audiocpp_proc_") ? "audiocpp_proc_" : "audiocpp_"}${model}`;
  }
  return label;
};

/** The text that was spoken (or the prompt that made the clip). */
export const titleOf = (g: GenerationRaw): string => {
  const t = (g.prompt || g.text || "").trim();
  return t || "(No text)";
};

/** The metadata dates are "2024-08-30 16:19:51.647890" or "2023-05-27_13-06-13". */
export const dateOf = (g: GenerationRaw): Date | null => {
  const s = (g.date ?? "").trim();
  let d: Date | null = null;
  const space = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d+))?/.exec(s);
  if (space) {
    // Milliseconds only: longer fractions are not read by every browser.
    d = new Date(`${space[1]}T${space[2]}.${(space[3] ?? "0").slice(0, 3).padEnd(3, "0")}`);
  } else {
    const us = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/.exec(s);
    if (us) d = new Date(+us[1], +us[2] - 1, +us[3], +us[4], +us[5], +us[6]);
  }
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

const show = (v: unknown): string => {
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return JSON.stringify(v);
};

const isEmpty = (v: unknown) =>
  v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** "None" is what Bark writes for no voice. */
const isNone = (v: unknown) => v === "None" || v === "none";

export const chipsOf = (g: GenerationRaw): Chip[] => {
  const rec = g as unknown as Record<string, unknown>;
  const chips: Chip[] = [];
  for (const { keys, label } of CHIP_KEYS) {
    const key = keys.find((k) => !isEmpty(rec[k]) && !isNone(rec[k]));
    if (key) chips.push({ label, value: show(rec[key]) });
  }
  return chips;
};

/** Everything else the file says, as key / value pairs, empty values left out. */
export const detailsOf = (g: GenerationRaw): Detail[] =>
  Object.entries(g)
    .filter(([k, v]) => !HIDDEN_KEYS.has(k) && !isEmpty(v))
    .map(([k, v]) => ({ key: k.replace(/_/g, " "), value: show(v) }));

/** The text a search box matches: the words, the model and every shown value. */
export const searchTextOf = (g: GenerationRaw): string =>
  [titleOf(g), modelOf(g), ...detailsOf(g).map((d) => d.value)].join("\n").toLowerCase();

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Today", "Yesterday", or the date, for the heading above a day's cards. */
export const dayLabel = (d: Date | null, now: Date = new Date()): string => {
  if (!d) return "Undated";
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
    month: "long",
    day: "numeric",
  });
};

export type DayGroup = { label: string; items: GenerationRaw[] };

/** Groups a newest-first list by day, keeping the order. */
export const groupByDay = (items: GenerationRaw[], now: Date = new Date()): DayGroup[] => {
  const groups: DayGroup[] = [];
  for (const g of items) {
    const label = dayLabel(dateOf(g), now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(g);
    else groups.push({ label, items: [g] });
  }
  return groups;
};

/** "m:ss" for a clip's position. */
export const clock = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The page a generation was made on, for the link back on its card.
 *
 * New generations say where: the metadata has `_source` with `page` (written by
 * the Go side, which knows its pages: the Assistant, OpenAI client, ONNX,
 * audio.cpp, MiniMax) and / or `package` (written by the Python save-metadata
 * decorator, which knows the extension). Older ones are worked out from the model
 * name in the metadata or the folder name, which finds the engine pages and the
 * Go ones but not which of several pages of an engine was used. The file can come
 * from anywhere (a copied folder), so `page` is only followed when it is a plain
 * path inside this app.
 */
export type SourceLink = { href: string; label: string };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const ALL_MODELS: Model[] = MODEL_GROUPS.flatMap((g) => g.models);

/**
 * The model pages moved under /react (/text-to-speech/kokoro is now
 * /react/text-to-speech/kokoro). Generations saved before that name the old path,
 * and newer ones the new: both are one page, so paths are compared without the prefix.
 */
const canon = (path: string): string => path.replace(/^\/react(?=\/)/, "");

/** Pages that are not a model's page, by their path (without the /react prefix). */
const OTHER_PAGES: Record<string, string> = {
  "/assistant": "Assistant",
  "/openai": "OpenAI",
  "/onnx": "ONNX",
  "/onnx-transcribe": "ONNX transcribe",
  "/onnx-process": "ONNX enhance and separate",
  "/onnx-analyze": "ONNX analyze",
  "/audiocpp": "audio.cpp",
  "/audiocpp-process": "audio.cpp convert and separate",
  "/text-to-speech/minimax-tts": "MiniMax TTS",
};

/** The model name in the metadata (or the folder) of clips made before `_source`. */
const typeAlias = (type: string): string | null => {
  if (type === "assistant") return "/assistant";
  if (type === "minimax_cloud_tts" || type === "minimax") return "/react/text-to-speech/minimax-tts";
  if (type.startsWith("openai_")) return "/openai";
  const onnxShape = /^onnx_(transcribe|process|analyze)_/.exec(type);
  if (onnxShape) return `/onnx-${onnxShape[1]}`;
  if (type.startsWith("onnx_")) return "/onnx";
  if (type.startsWith("audiocpp_proc_")) return "/audiocpp-process";
  if (type.startsWith("audiocpp_")) return "/audiocpp";
  return null;
};

/** The words a model is known by: its title, its package, the parts of its path. */
const keysOf = (m: Model): string[] =>
  [m.title, m.pkg?.split(".").pop() ?? "", ...canon(m.href).split("/").slice(2)].map(norm).filter(Boolean);

const modelOfType = (type: string, pool: Model[]): Model | undefined => {
  const t = norm(type);
  if (!t) return undefined;
  return (
    pool.find((m) => keysOf(m).includes(t)) ??
    // "tortoise.v3" is Tortoise; short names ("mms") only match whole.
    pool.find((m) => keysOf(m).some((k) => k.length >= 4 && t.startsWith(k)))
  );
};

const SAFE_PAGE = /^\/(?!\/)[A-Za-z0-9_\-./]*(\?[A-Za-z0-9_\-.=&%]*)?$/;
const SAFE_PACKAGE = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;

const labelOfPage = (page: string): string => {
  const path = page.split("?")[0];
  const m = ALL_MODELS.find((x) => canon(x.href) === canon(path));
  if (m) return m.title;
  if (OTHER_PAGES[canon(path)]) return OTHER_PAGES[canon(path)];
  const last = path.split("/").filter(Boolean).pop() ?? "page";
  return last.replace(/[-_]/g, " ");
};

/** A package that was split into several: older generations name the old one (audiocraft, now Musicgen and MAGNeT). */
const SPLIT_PACKAGES: Record<string, string[]> = {
  "tts_webui_extension.audiocraft": ["tts_webui_extension.musicgen", "tts_webui_extension.magnet"],
};

export const sourceOf = (g: GenerationRaw): SourceLink | null => {
  const src = (g as unknown as { _source?: { page?: unknown; package?: unknown } })._source;
  const page = typeof src?.page === "string" ? src.page : "";
  const pkg = typeof src?.package === "string" ? src.package : "";
  const type = modelOf(g);

  // The model pages that used to be this app's own now ship with their extensions: an old address names the engine page.
  const legacy = page ? legacyModelPage(page) : null;
  if (legacy) {
    const model = ALL_MODELS.find((x) => x.href === legacy.split("?")[0]);
    return { href: legacy, label: model?.title ?? labelOfPage(page) };
  }

  if (page && SAFE_PAGE.test(page)) return { href: page, label: labelOfPage(page) };

  if (pkg && SAFE_PACKAGE.test(pkg)) {
    const pool = ALL_MODELS.filter((m) => (SPLIT_PACKAGES[pkg] ?? [pkg]).includes(m.pkg ?? ""));
    const m = modelOfType(type, pool) ?? pool[0];
    if (m) return { href: m.href, label: m.title };
    return {
      href: enginePageHref(pkg),
      label: pkg.replace(/^tts_webui_extension\./, "").replace(/_/g, " "),
    };
  }

  const alias = typeAlias(type);
  if (alias) return { href: alias, label: labelOfPage(alias) };
  const m = modelOfType(type, ALL_MODELS);
  return m ? { href: m.href, label: m.title } : null;
};
