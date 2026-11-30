import React from "react";
import type { ExtPage } from "../ext-host/registry";
import { MANIFEST_URL } from "./load";
import type { ExtPageEntry } from "./types";

/**
 * The sidebar entries of the installed extension pages. Each goes into the category its record names (`nav.group`: the
 * text of a top-level entry, for example "Text-to-Speech"), tagged like the other providers there ("Python · ...",
 * "audio.cpp · ...", "ONNX · ..."): "Extension · <name>". A page that names no category, or one the menu does not have,
 * goes under Tools. They are the host's own `ExtPage` entries, so the menu code of the add-on modules places them
 * (ext-host/menu.ts); the component is never used, the path is drawn by the extension-page route.
 */
export const EXT_PAGE_TAG = "Extension";
export const FALLBACK_GROUP = "Tools";

const NoComponent: React.ComponentType = () => null;

export const extPageHref = (id: string) => `/react/ext-page/${encodeURIComponent(id)}`;

/** `topLevel` is the text of the menu's top-level entries (the groups a page can ask for). */
export function navPagesFromManifest(entries: Pick<ExtPageEntry, "id" | "name" | "nav" | "bundled">[], topLevel: readonly string[]): ExtPage[] {
  const known = new Set(topLevel);
  // A page an engine carries is that engine's Bundled view (its page under Python), so it has no entry of its own.
  return entries.filter((e) => !e.bundled).map((e) => {
    const asked = e.nav?.group;
    const group = asked && known.has(asked) ? asked : FALLBACK_GROUP;
    const name = e.name?.trim() || e.id;
    return { path: extPageHref(e.id), title: name, component: NoComponent, nav: { label: `${EXT_PAGE_TAG} · ${name}`, group } };
  });
}

// ------------------------------------------------------------------ the installed list, shared by the menu

let entries: Pick<ExtPageEntry, "id" | "name" | "nav" | "bundled">[] = [];
let loaded = false;
const listeners = new Set<() => void>();

async function refresh() {
  try {
    const res = await fetch(MANIFEST_URL, { cache: "no-store" });
    // 403: the control port, which does not run extension pages; it has no entries to show
    const body = res.ok ? ((await res.json()) as { pages?: unknown }) : {};
    const next = Array.isArray(body.pages) ? (body.pages as ExtPageEntry[]).filter((p) => p && typeof p.id === "string").map((p) => ({ id: p.id, name: p.name, nav: p.nav, bundled: p.bundled })) : [];
    if (JSON.stringify(next) !== JSON.stringify(entries)) {
      entries = next;
      listeners.forEach((l) => l());
    }
  } catch {
    // the list could not be read: the menu keeps what it had
  } finally {
    loaded = true;
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  if (!loaded) void refresh();
  return () => void listeners.delete(l);
};

/** The installed extension pages as menu entries (empty until the list is read). Read again when the window gets focus. */
export function useExtPageNav(topLevel: readonly string[]): ExtPage[] {
  const list = React.useSyncExternalStore(subscribe, () => entries, () => entries);
  React.useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  const key = topLevel.join("\u0000");
  return React.useMemo(() => navPagesFromManifest(list, topLevel), [list, key]); // eslint-disable-line react-hooks/exhaustive-deps
}
