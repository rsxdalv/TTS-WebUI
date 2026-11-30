import type { Page } from "../schema-ui/contract";
import type { PageOptions } from "../schema-ui/host";
import { MAX_FILE_BYTES, prepareExtPage, type ExtPageEntry } from "./prepare";

export const MANIFEST_URL = "/ext-page/manifest.json";

/** What the host knows of one installed extension page. */
export type ExtPageRecord = {
  entry: ExtPageEntry;
  /** ok: drawn. rejected: it did not pass the check or asks for more than was approved. failed: its files could not be read. */
  status: "ok" | "rejected" | "failed";
  reasons: string[];
  notes: string[];
  page?: Page;
  options?: PageOptions;
};

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** A file of the page, as text, only from the host's own file route and only up to the size limit. */
async function readText(fetchFn: Fetch, url: string, what: string): Promise<string> {
  if (!url.startsWith("/ext-page/files/")) throw new Error(`${what}: the address is not one of this app's page files`);
  const res = await fetchFn(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${what}: ${res.status} ${res.statusText}`.trim());
  const text = await res.text();
  if (text.length > MAX_FILE_BYTES) throw new Error(`${what} is over ${MAX_FILE_BYTES} bytes`);
  return text;
}

/** Reads one entry's files and checks them. Never throws: a page that cannot be read is a record that says why. */
export async function loadExtPage(entry: ExtPageEntry, fetchFn: Fetch = fetch): Promise<ExtPageRecord> {
  try {
    const [pageText, logicText] = await Promise.all([readText(fetchFn, entry.page, "the page file"), entry.logic ? readText(fetchFn, entry.logic, "the logic file") : Promise.resolve(undefined)]);
    let json: unknown;
    try {
      json = JSON.parse(pageText);
    } catch {
      return { entry, status: "rejected", reasons: ["the page file is not JSON"], notes: [] };
    }
    const prepared = prepareExtPage(entry, json, logicText);
    if (!prepared.ok) return { entry, status: "rejected", reasons: prepared.reasons, notes: [] };
    return { entry, status: "ok", reasons: [], notes: prepared.notes, page: prepared.page, options: prepared.options };
  } catch (e) {
    return { entry, status: "failed", reasons: [String(e instanceof Error ? e.message : e)], notes: [] };
  }
}

/** The installed pages, each checked. No manifest, or an answer that is not the manifest, is an empty list. */
export async function loadExtPages(fetchFn: Fetch = fetch): Promise<ExtPageRecord[]> {
  let entries: ExtPageEntry[] = [];
  try {
    const res = await fetchFn(MANIFEST_URL, { cache: "no-store" });
    if (!res.ok) return [];
    const body = (await res.json()) as { pages?: unknown };
    if (Array.isArray(body.pages)) entries = body.pages as ExtPageEntry[];
  } catch {
    return [];
  }
  return Promise.all(entries.map((e) => loadExtPage(e, fetchFn)));
}
