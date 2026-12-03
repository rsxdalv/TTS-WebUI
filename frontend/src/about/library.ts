import { parseAbout, type AboutBody } from "./schema";

/**
 * The About library: one file per model family, `<family>.json`, kept in one place so that every build of a model
 * (the Python extension, audio.cpp, ONNX, a third party's) shows the same page. The folder is `frontend/public/about-library/`
 * and the app reads it from its own address today. It can live elsewhere: the base address is a setting
 * (localStorage "about.library", an https address or a path, ending in "/"), so moving the library to a server
 * is a change of that one value, not of the app. A file is checked (schema.ts) whichever side it comes from.
 */
export const DEFAULT_LIBRARY = "/about-library/";
export const LIBRARY_SETTING = "about.library";

/** A file is a page of text and links: more than this is not one (samples would be separate files). */
export const MAX_ABOUT_BYTES = 256 * 1024;

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;

export const libraryBase = (): string => {
  try {
    const v = localStorage.getItem(LIBRARY_SETTING);
    if (v && /^(https:\/\/|\/(?!\/))/.test(v)) return v.endsWith("/") ? v : v + "/";
  } catch {
    // no storage: the default
  }
  return DEFAULT_LIBRARY;
};

export type AboutResult = { ok: true; about: AboutBody } | { ok: false; error: string; missing?: boolean };

const cache = new Map<string, Promise<AboutResult>>();

/** For tests. */
export const clearAboutCache = () => cache.clear();

const load = async (id: string, base: string, fetchFn: typeof fetch): Promise<AboutResult> => {
  let res: Response;
  try {
    res = await fetchFn(`${base}${id}.json`, { credentials: "omit", referrerPolicy: "no-referrer" });
  } catch (e) {
    return { ok: false, error: `the library could not be reached (${e instanceof Error ? e.message : String(e)})` };
  }
  if (res.status === 404) return { ok: false, missing: true, error: `the library has no page for "${id}"` };
  if (!res.ok) return { ok: false, error: `the library answered ${res.status}` };
  const text = await res.text();
  if (text.length > MAX_ABOUT_BYTES) return { ok: false, error: "the page is too big" };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, error: "the page is not JSON" };
  }
  const parsed = parseAbout(json, id);
  return parsed.ok ? { ok: true, about: parsed.about } : { ok: false, error: `the page is not valid: ${parsed.error}` };
};

/**
 * The library's page for a family. Never throws. A good answer is kept for the session; a failed one is not, so the
 * next visit asks again.
 */
export const fetchAbout = (id: string, fetchFn: typeof fetch = fetch, base: string = libraryBase()): Promise<AboutResult> => {
  if (!ID.test(id)) return Promise.resolve({ ok: false, error: "not a family name" });
  const key = base + id;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = load(id, base, fetchFn);
  cache.set(key, p);
  void p.then((r) => {
    if (!r.ok) cache.delete(key);
  });
  return p;
};
