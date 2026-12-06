/**
 * Loads the add-on modules the host lists in /ext-ui/manifest.json: each one is
 * an ES module that import()s, and calls its `register(host)`. Trusted code (it
 * runs with the app's own privileges), so there is no sandbox here; what the
 * loader guarantees is that one bad module does not stop the app or the others.
 */
import {
  HOST_API,
  HOST_BUILD,
  dropModule,
  hostApiFor,
  setManifestState,
  setModuleStatus,
  type HostApi,
  type ModuleStatus,
} from "./registry";
import type { ManifestFrame } from "../frame/ExtFramePage";

export type ManifestModule = {
  id: string;
  name?: string;
  /** URL of the entry module, served by the host. */
  url: string;
  css?: string[];
  /** The contract the module was built against. */
  hostApi?: number;
  build?: string;
};

/** `frames` are lane D's untrusted pages (frame/extFrames.tsx); a manifest from before them has none. */
export type Manifest = { modules: ManifestModule[]; frames?: ManifestFrame[] };

type Register = (host: HostApi) => void | (() => void) | Promise<void | (() => void)>;

/** What a module may export: `register`, or a default export holding it. */
export const registerOf = (mod: any): Register | undefined => {
  if (typeof mod?.register === "function") return mod.register;
  if (typeof mod?.default === "function") return mod.default;
  if (typeof mod?.default?.register === "function") return mod.default.register.bind(mod.default);
  return undefined;
};

export type LoaderDeps = {
  fetchManifest: () => Promise<Manifest>;
  importModule: (url: string) => Promise<unknown>;
  /** Turns the manifest's frames into pages. Without it frames are not shown (the tests of the modules need none). */
  registerFrames?: (frames: ManifestFrame[]) => ModuleStatus[] | Promise<ModuleStatus[]>;
  addStylesheet: (id: string, href: string) => void;
  /** Refuse a module built for another build of the host, not only another host API. Off by default: the barrel is unstable by design, so a mismatch is shown, not blocked. */
  strictBuild?: boolean;
};

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function loadModule(m: ManifestModule, deps: LoaderDeps): Promise<ModuleStatus> {
  const base: ModuleStatus = {
    id: m.id,
    name: m.name || m.id,
    state: "loading",
    builtAgainst: { hostApi: m.hostApi, build: m.build },
    pages: [],
  };
  setModuleStatus(base);
  const finish = (s: Partial<ModuleStatus>) => {
    const status = { ...base, ...s };
    setModuleStatus(status);
    return status;
  };

  if (m.hostApi !== HOST_API) {
    return finish({
      state: "incompatible",
      message: `built for host API ${m.hostApi ?? "unknown"}, this app has ${HOST_API}`,
    });
  }
  const buildNote = m.build && m.build !== HOST_BUILD ? `built for build ${m.build}, this app is ${HOST_BUILD}` : undefined;
  if (buildNote && deps.strictBuild) return finish({ state: "incompatible", message: buildNote });

  try {
    (m.css ?? []).forEach((href) => deps.addStylesheet(m.id, href));
    const mod = await deps.importModule(m.url);
    const register = registerOf(mod);
    if (!register) throw new Error("the module exports no register(host)");
    const host = hostApiFor(m.id);
    await register(host);
    return finish({ state: "loaded", message: buildNote });
  } catch (e) {
    dropModule(m.id);
    return finish({ state: "failed", message: messageOf(e) });
  }
}

/** Loads every module of the manifest. They start together and none blocks another. */
export async function loadAll(deps: LoaderDeps): Promise<ModuleStatus[]> {
  let manifest: Manifest;
  try {
    manifest = await deps.fetchManifest();
  } catch (e) {
    // 403: the control port, whose setting keeps add-ons off it. Anything else (a build without the
    // route, a server that is down): there are no add-ons.
    setManifestState(e instanceof ManifestError && e.status === 403 ? "blocked" : "none");
    return [];
  }
  setManifestState("ok");
  // Frames are not code of ours and need no import, so they register at once; a failure there hides no module.
  const frames = Promise.resolve()
    .then(() => deps.registerFrames?.(manifest.frames ?? []) ?? [])
    .catch(() => [] as ModuleStatus[]);
  const [modules, framed] = await Promise.all([Promise.all((manifest.modules ?? []).map((m) => loadModule(m, deps))), frames]);
  return [...modules, ...framed];
}

/** The module list could not be read; `status` is the HTTP status. */
export class ManifestError extends Error {
  constructor(public status: number) {
    super(`manifest: ${status}`);
  }
}

/** The browser's dependencies. */
export const browserDeps = (): LoaderDeps => ({
  fetchManifest: async () => {
    const r = await fetch("/ext-ui/manifest.json", { cache: "no-store" });
    if (!r.ok) throw new ManifestError(r.status);
    return r.json();
  },
  // The URL is a runtime value on purpose: Vite must not try to bundle it.
  importModule: (url) => import(/* @vite-ignore */ url),
  registerFrames: async (frames) => (await import("../frame/extFrames")).registerFrames(frames),
  addStylesheet: (id, href) => {
    // Imported into the `addon` layer, which globals.css puts below every layer of the host: an add-on's
    // own Tailwind utilities (.flex ...) must not beat the host's (they did: the mobile top bar showed on desktop).
    const style = document.createElement("style");
    style.dataset.addon = id;
    style.textContent = `@import url(${JSON.stringify(href)}) layer(addon);`;
    document.head.appendChild(style);
  },
});

let started = false;
/** Called once after the app has rendered, so a slow or broken module never delays the first paint. */
export function loadExtensionModules(deps: LoaderDeps = browserDeps()): Promise<ModuleStatus[]> {
  if (started) return Promise.resolve([]);
  started = true;
  return loadAll(deps);
}
