/**
 * Zero-Gradio: the tabs of Gradio extensions drawn by this frontend instead of
 * Gradio's own page. One entry per engine; adding an engine is one entry here
 * (and, optionally, a generated tab: scripts/zero-gradio/gen-tsx.mjs).
 *
 * The stages, from the least to the most change. Each one is a way to draw the
 * same tab; the Python function behind every button is the extension's own.
 */
export type StageId = "classic" | "mirror" | "lite" | "custom";

export type StageDef = { id: StageId; name: string; blurb: string };

export const STAGES: StageDef[] = [
  { id: "classic", name: "Classic", blurb: "Gradio's own page, in a frame" },
  { id: "mirror", name: "Mirror", blurb: "our renderer on the Gradio engine" },
  { id: "lite", name: "Lite", blurb: "our renderer on the Gradio-free shim" },
  { id: "custom", name: "Custom", blurb: "generated code, hand-editable" },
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
 * The stage page an engine that is ready should be shown on, or null when the engine page's own frame is the right
 * view. The shim has no page of its own (it only serves the tab's description), so it always goes to a renderer
 * stage; the Gradio engine goes to Mirror when that is the stage, else stays (Classic, or a fall back from the shim).
 */
export const stagePageFor = (a: { variant?: string; ui_stage?: string }, def?: EngineDef): StageId | null => {
  const stage = landingStage(a.ui_stage, def ?? { id: "", title: "", pkg: "" });
  if (a.variant === "shim") return stage === "lite" || stage === "custom" ? stage : "lite";
  return stage === "mirror" ? "mirror" : null;
};

/**
 * Where the two backends answer. Defaults are the router's: the Gradio engine at
 * /<pkg>, the shim (a second process of the same package, started with the
 * Gradio-free harness) at /zero-gradio/shim/<pkg>. Either can be pointed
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

/** Each stage of an engine is a page of its own: /zero-gradio/<engine>/<stage>. */
export const stageHref = (engine: string, stage: StageId) => `/zero-gradio/${engine}/${stage}`;

/**
 * The overview of an engine: all its stages and backends. Without `all` the address is the engine itself (the menu
 * entry): the page opens the engine and lands on the stage it starts on. An engine that is not in ENGINES has its
 * package name (with dots) as its id, and the static server takes a last path segment with a dot for a missing
 * file: the slash after it keeps the page loadable.
 */
export const engineHref = (engine: string, all = false) =>
  `/zero-gradio/${engine}${engine.includes(".") ? "/" : ""}${all ? "?all=1" : ""}`;
