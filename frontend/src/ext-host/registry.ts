/**
 * The registry of add-on modules (lane C: trusted ES modules built against this
 * host). A module's `register(host)` call fills it; the router, the menu and
 * the Add-ons part of the Installed page read it. See documentation/core-rewrite/EXTENSION-MODULES.md.
 */
import type React from "react";
import { useSyncExternalStore } from "react";

/** The contract number of the host API a module is built against. Bumped when register()/HostApi break. */
export const HOST_API = 1;

/** Which build of the host this is: the git commit of the frontend build, or "dev". */
declare const __TTS_HOST_BUILD__: string | undefined;
export const HOST_BUILD: string = typeof __TTS_HOST_BUILD__ === "string" ? __TTS_HOST_BUILD__ : "dev";

export type ExtPage = {
  /** The path the page answers on, for example /ext/hello. A path of the built-in routes wins over it. */
  path: string;
  title: string;
  component: React.ComponentType;
  /** A sidebar entry for the page. `group` is the text of a top-level menu entry to put it under; none, the top level. */
  nav?: { label: string; group?: string };
};

export type ModuleState = "loading" | "loaded" | "failed" | "incompatible";

export type ModuleStatus = {
  id: string;
  name: string;
  state: ModuleState;
  /** Why it did not load, or a note about a loaded one (built for another build). */
  message?: string;
  builtAgainst?: { hostApi?: number; build?: string };
  pages: string[];
};

/** What register() receives. A new member is a minor change; renaming or removing one bumps HOST_API. */
export interface HostApi {
  readonly hostApi: number;
  readonly build: string;
  /** The module's own id, from the manifest. */
  readonly id: string;
  /** Adds a page (and its sidebar entry). Returns a function that takes it away again. */
  registerPage(page: ExtPage): () => void;
}

/**
 * What asking for the module list came to: "pending" until it answered; "ok";
 * "blocked" (this is the control port and its setting keeps add-ons off it, so a
 * page there has no add-ons and says why); "none" (no list could be read).
 */
export type ManifestState = "pending" | "ok" | "blocked" | "none";

type State = { pages: (ExtPage & { owner: string })[]; modules: ModuleStatus[]; manifest: ManifestState };

let state: State = { pages: [], modules: [], manifest: "pending" };
const listeners = new Set<() => void>();

const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};

export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const snapshot = () => state;

/** The registry, for components. */
export const useExtState = () => useSyncExternalStore(subscribe, snapshot, snapshot);

export const pageForPath = (pages: ExtPage[], pathname: string): ExtPage | undefined => {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return pages.find((x) => x.path === p) ?? pages.find((x) => x.path.endsWith("/*") && p.startsWith(x.path.slice(0, -1)));
};

export function setManifestState(manifest: ManifestState) {
  set({ ...state, manifest });
}

export function setModuleStatus(status: ModuleStatus) {
  const rest = state.modules.filter((m) => m.id !== status.id);
  set({ ...state, modules: [...rest, status].sort((a, b) => a.id.localeCompare(b.id)) });
}

/** The HostApi of one module. A path another module already holds is refused: the first one keeps it. */
export function hostApiFor(id: string): HostApi {
  return {
    hostApi: HOST_API,
    build: HOST_BUILD,
    id,
    registerPage(page) {
      if (!page.path.startsWith("/") || page.path.startsWith("/api/") || page.path === "/api") {
        throw new Error(`add-on ${id}: page path ${JSON.stringify(page.path)} must start with / and not be under /api`);
      }
      const clash = state.pages.find((p) => p.path === page.path);
      if (clash) throw new Error(`add-on ${id}: the path ${page.path} already belongs to ${clash.owner}`);
      const entry = { ...page, owner: id };
      set({ ...state, pages: [...state.pages, entry] });
      return () => set({ ...state, pages: state.pages.filter((p) => p !== entry) });
    },
  };
}

/** Takes away everything a module registered (used when it fails half way). */
export function dropModule(id: string) {
  set({ ...state, pages: state.pages.filter((p) => p.owner !== id) });
}

/** For tests. */
export function resetRegistry() {
  set({ pages: [], modules: [], manifest: "pending" });
}
