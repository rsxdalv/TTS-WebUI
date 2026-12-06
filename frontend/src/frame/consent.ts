import { PERMISSIONS, type FrameManifest, type Permission } from "./protocol";

/**
 * What the user has agreed to, per frame. A frame is someone else's code, so the first time it is shown (and again
 * when an update asks for more) the page says what it may do and waits for a yes. A frame with no permissions needs
 * none: it can compute and draw, nothing else.
 *
 * The answer is kept in this browser (localStorage). It is not a security boundary against someone who can already
 * write the page's storage; it is the record of the user's choice, and the bridge still enforces the manifest.
 */
export type Consent = { permissions: Permission[]; engine?: string };

export const CONSENT_KEY = "tts-frame-consent";

type Store = Pick<Storage, "getItem" | "setItem">;

const known = new Set<string>(PERMISSIONS);

/** What each permission means, in the words the consent card shows. */
export function describePermissions(m: Pick<FrameManifest, "permissions" | "engine">): string[] {
  const text: Record<Permission, string> = {
    toast: "Show short messages under the page",
    audio: m.engine
      ? `Play audio it makes, or audio from the engine ${m.engine}`
      : "Play audio it makes",
    engine: `Send requests to its engine, ${m.engine ?? "(none named)"}, and read the answers. It cannot reach anything else`,
    nav: "Open other pages of this app",
    storage: "Keep its own settings in this browser (up to 256 KB)",
  };
  return m.permissions.map((p) => text[p]);
}

const readAll = (store: Store): Record<string, unknown> => {
  try {
    const v = JSON.parse(store.getItem(CONSENT_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** The stored answer for a frame, or undefined (nothing, or something that is not an answer). */
export function readConsent(store: Store, id: string): Consent | undefined {
  const all = readAll(store);
  if (!own(all, id)) return undefined;
  const c = all[id] as { permissions?: unknown; engine?: unknown } | null;
  if (!c || typeof c !== "object" || !Array.isArray(c.permissions)) return undefined;
  const permissions = c.permissions.filter((p): p is Permission => typeof p === "string" && known.has(p));
  return { permissions, engine: typeof c.engine === "string" ? c.engine : undefined };
}

/** Does showing this frame need the user's answer? Yes when it asks for something the stored answer does not cover. */
export function needsConsent(stored: Consent | undefined, m: Pick<FrameManifest, "permissions" | "engine">): boolean {
  if (m.permissions.length === 0) return false;
  if (!stored) return true;
  const have = new Set(stored.permissions);
  if (!m.permissions.every((p) => have.has(p))) return true;
  // the engine it may talk to is part of the grant: another package is a new question
  return m.permissions.includes("engine") && stored.engine !== m.engine;
}

export function writeConsent(store: Store, id: string, m: Pick<FrameManifest, "permissions" | "engine">): void {
  // a null-prototype record: an id such as __proto__ is an ordinary key there
  const all: Record<string, unknown> = Object.assign(Object.create(null), readAll(store));
  all[id] = { permissions: m.permissions, engine: m.engine };
  try {
    store.setItem(CONSENT_KEY, JSON.stringify(all));
  } catch {
    // storage is full or blocked: the question comes back next time
  }
}

export function clearConsent(store: Store, id: string): void {
  const all: Record<string, unknown> = Object.assign(Object.create(null), readAll(store));
  delete all[id];
  try {
    store.setItem(CONSENT_KEY, JSON.stringify(all));
  } catch {
    // nothing to keep
  }
}

/** localStorage when the browser gives it, else a store that forgets (every visit asks again). */
export function browserStore(): Store {
  try {
    return window.localStorage;
  } catch {
    const mem = new Map<string, string>();
    return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) };
  }
}
