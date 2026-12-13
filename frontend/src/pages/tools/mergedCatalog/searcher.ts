// The ONNX searcher's models as catalog cards: a typed search asks the searcher, and what it finds (and is not
// installed yet) is listed with the rest.
import { DEFAULT_SERVER, getJson } from "../../../components/onnx/search/api";
import { readCatalogServer } from "../../../components/onnx/search/catalogServer";
import type { Entry, Result } from "../../../components/onnx/search/types";
import type { CategoryId } from "../../launcher/extensions";
import type { CatalogItem } from "./items";

/** Shortest text worth asking the searcher about. */
export const MIN_SEARCH = 2;
/** How many models one search brings in; "Open the searcher" has the rest. */
export const SEARCH_LIMIT = 24;
/** How long an answer is reused. The server keeps its lists for an hour and a live search for ten minutes; this is the same ten. */
export const SEARCH_TTL_MS = 10 * 60 * 1000;
/** A failed ask is not kept as long. */
const FAILED_TTL_MS = 20 * 1000;

type Cached = { at: number; items: Entry[]; error: string };
const cache = new Map<string, Cached>();
const asking = new Map<string, Promise<Cached>>();

export const clearSearchCache = () => {
  cache.clear();
  asking.clear();
};

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * The searcher's answer for a text: from the cache while it is fresh, else asked (once, however many callers).
 * Never rejects: a failure is in `error`.
 */
export async function searchModels(
  text: string,
  opts: { server?: string; now?: () => number; get?: (url: string) => Promise<Result> } = {},
): Promise<{ items: Entry[]; error: string }> {
  const q = norm(text);
  if ([...q].length < MIN_SEARCH) return { items: [], error: "" };
  const server = (opts.server ?? readCatalogServer()).trim().replace(/\/+$/, "") || DEFAULT_SERVER;
  const now = opts.now ?? Date.now;
  const key = `${server}\n${q}`;
  const known = cache.get(key);
  if (known && now() - known.at < (known.error ? FAILED_TTL_MS : SEARCH_TTL_MS)) return known;
  const pending = asking.get(key);
  if (pending) return pending;
  const url = `${server}/models?${new URLSearchParams({ q, stack: "true", limit: String(SEARCH_LIMIT) })}`;
  const run = (opts.get ?? ((u: string) => getJson<Result>(u)))(url).then(
    (r): Cached => ({ at: now(), items: r.items ?? [], error: "" }),
    (e): Cached => ({ at: now(), items: [], error: e instanceof Error ? e.message : String(e) }),
  );
  asking.set(key, run);
  const done = await run;
  asking.delete(key);
  cache.set(key, done);
  return done;
}

const CATEGORY_OF_TASK: Record<string, CategoryId> = {
  tts: "text-to-speech",
  stt: "speech-to-text",
  "audio-gen": "audio-music-generation",
  "audio-convert": "audio-conversion",
  enhancement: "audio-conversion",
  separation: "audio-conversion",
};

/** What the searcher calls a task, in words. */
const TASK_TEXT: Record<string, string> = {
  tts: "Text to speech",
  stt: "Speech to text",
  vad: "Voice activity detection",
  "audio-gen": "Music and sound generation",
  "audio-convert": "Audio conversion",
  enhancement: "Noise removal",
  separation: "Source separation",
  speaker: "Speaker identification",
  punctuation: "Punctuation",
  kws: "Keyword spotting",
  tagging: "Sound tags",
};
export const taskText = (task: string) => TASK_TEXT[task] ?? task;

const facts = (e: Entry) => [taskText(e.task), e.language, e.license, e.size_mb ? `${Math.round(e.size_mb)} MB` : ""].filter(Boolean).join(" · ");

/**
 * Cards for what the searcher found that the list does not already have: a model installed from the searcher is an
 * ONNX entry of the list (same package), so it is left out here.
 */
export function searcherItems(found: Entry[], have: CatalogItem[]): CatalogItem[] {
  const packages = new Set(have.flatMap((i) => i.builds.map((b) => b.package_name)));
  return found
    .filter((e) => !(e.package && packages.has(e.package)))
    .map((e) => ({
      key: `onnx-search:${e.origin}/${e.name}`,
      name: e.title || e.name,
      description: facts(e),
      runtime: "ONNX" as const,
      category: CATEGORY_OF_TASK[e.task] ?? "tools",
      builds: [],
      search: e,
    }));
}

// ---- the audio.cpp searcher ----

/** A family of /api/go-data/audiocpp-search/models: only what the catalog uses. */
export type AudioCppFamily = {
  family: string;
  name: string;
  description?: string;
  status: string;
  tasks: string[];
  license?: string;
  packages: { id: string; offer: boolean; why_not?: string; size_mb: number }[];
};

export const AUDIOCPP_SERVER = "/api/go-data/audiocpp-search";

const familyCache = new Map<string, { at: number; items: AudioCppFamily[]; error: string }>();

/** The audio.cpp searcher's families for a text, cached like searchModels. Never rejects. */
export async function searchAudioCpp(
  text: string,
  opts: { now?: () => number; get?: (url: string) => Promise<{ items: AudioCppFamily[] }> } = {},
): Promise<{ items: AudioCppFamily[]; error: string }> {
  const q = norm(text);
  if ([...q].length < MIN_SEARCH) return { items: [], error: "" };
  const now = opts.now ?? Date.now;
  const known = familyCache.get(q);
  if (known && now() - known.at < (known.error ? FAILED_TTL_MS : SEARCH_TTL_MS)) return known;
  const url = `${AUDIOCPP_SERVER}/models?${new URLSearchParams({ q, limit: String(SEARCH_LIMIT) })}`;
  const done = await (opts.get ?? ((u: string) => getJson<{ items: AudioCppFamily[] }>(u)))(url).then(
    (r) => ({ at: now(), items: r.items ?? [], error: "" }),
    (e) => ({ at: now(), items: [] as AudioCppFamily[], error: e instanceof Error ? e.message : String(e) }),
  );
  familyCache.set(q, done);
  return done;
}

const AUDIOCPP_CATEGORY: Record<string, CategoryId> = {
  tts: "text-to-speech",
  asr: "speech-to-text",
  music: "audio-music-generation",
  sfx: "audio-music-generation",
  vc: "audio-conversion",
  sep: "audio-conversion",
  s2s: "audio-conversion",
};

/**
 * Cards for the audio.cpp families the searcher lists and the app cannot install. A family with a package the app
 * offers is already a card of the list (its models are extensions), so it is left out.
 */
export function audioCppSearchItems(found: AudioCppFamily[]): CatalogItem[] {
  return found
    .filter((f) => !f.packages.some((p) => p.offer))
    .map((f) => {
      const sizes = f.packages.map((p) => p.size_mb).filter(Boolean);
      return {
        key: `audiocpp-search:${f.family}`,
        name: f.name,
        description: f.description ?? "",
        runtime: "audio.cpp" as const,
        category: f.tasks.map((t) => AUDIOCPP_CATEGORY[t]).find(Boolean) ?? "other",
        builds: [],
        audioSearch: {
          family: f.family,
          status: f.status,
          why: f.packages.find((p) => p.why_not)?.why_not ?? "the app does not install this model",
          tasks: f.tasks,
          sizeMb: sizes.length ? Math.min(...sizes) : 0,
        },
      };
    });
}
