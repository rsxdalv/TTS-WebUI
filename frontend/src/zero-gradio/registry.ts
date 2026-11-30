import { enginePageHref } from "../functions/enginePath";

/**
 * Zero-Gradio: the tabs of Gradio extensions drawn by this frontend instead of
 * Gradio's own page. One entry per engine; adding an engine is one entry here
 * (and, optionally, a generated tab: scripts/zero-gradio/gen-tsx.mjs).
 *
 * The stages, from the least to the most change. Each one is a way to draw the
 * same tab; the Python function behind every button is the extension's own.
 */
export type StageId = "classic" | "mirror" | "lite" | "custom" | "bundled";

export type StageDef = { id: StageId; name: string; blurb: string };

export const STAGES: StageDef[] = [
  { id: "classic", name: "Classic", blurb: "Gradio's own page, in a frame" },
  { id: "mirror", name: "Mirror", blurb: "our renderer on the Gradio engine" },
  { id: "lite", name: "Lite", blurb: "our renderer on the Gradio-free shim" },
  { id: "custom", name: "Custom", blurb: "generated code, hand-editable" },
  { id: "bundled", name: "React", blurb: "the page the extension brings (an extension page, drawn by this app)" },
];

export type EngineDef = {
  id: string;
  title: string;
  /** The extension's package name: the engine route is /<pkg> on the public port. */
  pkg: string;
  /** The pre-generated tab (stage Custom), when there is one. */
  generated?: () => Promise<{ default: React.ComponentType<{ base: string }> }>;
};

export const ENGINES: Record<string, EngineDef> = {
  kokoro: {
    id: "kokoro",
    title: "Kokoro",
    pkg: "tts_webui_extension.kokoro",
    generated: () => import("./generated/kokoro"),
  },
  mms: {
    id: "mms",
    title: "MMS",
    pkg: "tts_webui_extension.mms",
    generated: () => import("./generated/mms"),
  },
};

const own = (id: string) => Object.prototype.hasOwnProperty.call(ENGINES, id);

/** An engine of the registry by its short id or its package name. */
export const registered = (idOrPkg: string): EngineDef | undefined =>
  own(idOrPkg) ? ENGINES[idOrPkg] : Object.values(ENGINES).find((e) => e.pkg === idOrPkg);

/**
 * The stage page an engine opens on, from the ui_stage Go resolved for it (catalog record, or the local override).
 * Custom needs a generated tab: without one the engine shows Lite, which is the same process. Anything else is Classic.
 */
export const landingStage = (uiStage: string | undefined, def: EngineDef): StageId => {
  switch (uiStage) {
    case "mirror":
    case "lite":
      return uiStage;
    case "custom":
      return def.generated ? "custom" : "lite";
    default:
      return "classic";
  }
};

/**
 * Which views an extension supports and which it prefers, in order (the extension's own ui/views.json, with the local override
 * first in `preferred`; `declared` when the package says it). Names are stage ids. An extension that declares none, or an older
 * core, has everything supported and `ui_stage` as the one preference, and shows every view.
 */
export type UIViews = { supported: string[]; preferred: string[]; declared?: boolean };

const isStage = (s: string): s is StageId => STAGES.some((x) => x.id === s);

/**
 * The view an engine opens on: the first preferred one that can be shown at all, not that is running right now (a bundled
 * page that is not installed, a custom view with no generated tab). `can` says undefined while that is not known yet, and
 * then the answer is undefined too, so the page does not flash another view first. Classic ends the list: an engine always has it.
 */
export const firstPreferred = (preferred: readonly string[], can: (id: StageId) => boolean | undefined): StageId | undefined => {
  for (const name of preferred) {
    if (!isStage(name)) continue;
    const ok = can(name);
    if (ok === undefined) return undefined;
    if (ok) return name;
  }
  return "classic";
};

/**
 * Where the two backends answer. Defaults are the router's: the Gradio engine at
 * /<pkg>, the shim (a second process of the same package, started with the
 * Gradio-free harness) at /zero-gradio/shim/<pkg> (a route of the Go router, not a page). Either can be pointed
 * elsewhere (the address field on the page, kept in this browser only).
 */
export type Backend = "gradio" | "shim";

export const defaultBase = (pkg: string, b: Backend) =>
  b === "gradio" ? `/${pkg}` : `/zero-gradio/shim/${pkg}`;

const key = (pkg: string, b: Backend) => `zero-gradio:${pkg}:${b}`;

export const savedBase = (pkg: string, b: Backend): string => {
  // ?gradio=<address> and ?shim=<address> on the page's URL set (and keep) an address
  const given = cleanBase(new URLSearchParams(window.location.search).get(b) ?? "");
  if (given) saveBase(pkg, b, given);
  try {
    return localStorage.getItem(key(pkg, b)) || defaultBase(pkg, b);
  } catch {
    return given ?? defaultBase(pkg, b);
  }
};

export const saveBase = (pkg: string, b: Backend, value: string) => {
  try {
    if (value && value !== defaultBase(pkg, b)) localStorage.setItem(key(pkg, b), value);
    else localStorage.removeItem(key(pkg, b));
  } catch {
    // private window: the choice lasts for this page only
  }
};

/** Only http(s) addresses (or a path on this origin) become a base: it ends up in an iframe src and in fetch(). */
export const cleanBase = (value: string): string | null => {
  try {
    const u = new URL(value.trim(), window.location.origin);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return value.trim().replace(/\/$/, "");
  } catch {
    return null;
  }
};

/** The name a stage goes by in the menus and on the pages: Classic is the engine's own Gradio page, "Gradio"; Bundled is the extension's page, "React". */
export const stageTitle = (s: StageDef) => (s.id === "classic" ? "Gradio" : s.name);

/**
 * The page of an engine, /python/<name>, shows its tab in one of the stages; `?stage=<id>` says which, and the engine's
 * own choice (its ui_stage) is the stage when that is missing.
 */
export const stageHref = (pkg: string, stage: StageId) => `${enginePageHref(pkg)}?stage=${stage}`;
