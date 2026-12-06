import type { ChangeItem, ChangeKind, ChangelogEntry } from "./entries";

/**
 * Which changelog applies, as plain functions so they can be tested without a
 * browser.
 */

export const changelogId = (version: string): string => `changelog.${version}`;

const numbers = (v: string): number[] | null => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

/** Negative when a is older than b; 0 when equal or not comparable. */
export const compareVersions = (a: string, b: string): number => {
  const x = numbers(a);
  const y = numbers(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

/** The entry of the running version: only that one is announced. No version, or none written for it: nothing. */
export const entryFor = (version: string | undefined, entries: readonly ChangelogEntry[]): ChangelogEntry | null =>
  (version && entries.find((e) => e.version === version)) || null;

/** The entries older than the running version, newest first (listed under "Older changes"). */
export const olderEntries = (version: string, entries: readonly ChangelogEntry[]): ChangelogEntry[] =>
  entries.filter((e) => e.version !== version && compareVersions(e.version, version) < 0);

const ORDER: ChangeKind[] = ["security", "new", "changed", "fixed"];

export const KIND_LABEL: Record<ChangeKind, string> = {
  security: "Security",
  new: "New",
  changed: "Changed",
  fixed: "Fixed",
};

/** The items grouped by kind, security first; kinds without items are left out. */
export const groupItems = (items: readonly ChangeItem[]): { kind: ChangeKind; items: ChangeItem[] }[] =>
  ORDER.map((kind) => ({ kind, items: items.filter((i) => i.kind === kind) })).filter((g) => g.items.length > 0);

/**
 * A first start gets the setup splash and nothing else: the changelog of that
 * version is marked as read without being shown. That is the case when the
 * setup notice is registered, applies, and has not been finished.
 */
export const setupComesFirst = (
  stored: Readonly<Record<string, unknown>>,
  registered: readonly { id: string; shouldShow?: () => boolean }[],
  setupId = "setup.security",
): boolean => !stored[setupId] && registered.some((n) => n.id === setupId && (n.shouldShow?.() ?? true));
