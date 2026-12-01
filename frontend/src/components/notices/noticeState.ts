import type { Notice } from "./registry";

/**
 * The host's decisions, as plain functions so they can be tested without a
 * browser: which notice is next, and what closing it means.
 */

/** The next notice: the registered ones not stored and not postponed, whose condition holds, highest priority first (then by id). */
export const pickNotice = (
  all: readonly Notice[],
  skip: ReadonlySet<string>,
  /** A notice asked for by id is shown whatever the rest says. */
  forced?: string | null,
): Notice | null => {
  if (forced) {
    const found = all.find((n) => n.id === forced);
    if (found) return found;
  }
  const ready = all.filter((n) => !skip.has(n.id) && (n.shouldShow?.() ?? true));
  ready.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  return ready[0] ?? null;
};

/** What the X and Escape do. */
export const closeActionOf = (n: Notice): "dismiss" | "later" => (n.once ? "dismiss" : "later");

const LATER_KEY = "tts-webui.notices.later";

type KeyValue = Pick<Storage, "getItem" | "setItem">;

const sessionStore = (): KeyValue | null => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
};

/** The ids postponed in this browser tab ("later"). */
export const loadLater = (store: KeyValue | null = sessionStore()): Set<string> => {
  try {
    const raw = JSON.parse(store?.getItem(LATER_KEY) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
};

export const saveLater = (later: ReadonlySet<string>, store: KeyValue | null = sessionStore()): void => {
  try {
    store?.setItem(LATER_KEY, JSON.stringify([...later]));
  } catch {
    // storage is blocked: "later" lasts until the page is reloaded
  }
};
