import { GenerationRaw } from "../../types/Generation";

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
  return parts.length >= 3 && parts[1] ? parts[1] : "unknown";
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
