/**
 * Zero-Gradio: the tabs of Gradio extensions drawn by this frontend instead of
 * Gradio's own page. One entry per engine; adding an engine is one entry here
 * (and, optionally, a generated tab: scripts/zero-gradio/gen-tsx.mjs).
 *
 * The stages, from the least to the most change. Each one is a way to draw the
 * same tab; the Python function behind every button is the extension's own.
 */
export type StageId = "classic" | "mirror" | "lite" | "custom";

export const STAGES: { id: StageId; letter: string; name: string; blurb: string }[] = [
  { id: "classic", letter: "0", name: "Classic", blurb: "Gradio's own page, in a frame" },
  { id: "mirror", letter: "A", name: "Mirror", blurb: "our renderer on the Gradio engine" },
  { id: "lite", letter: "B", name: "Lite", blurb: "our renderer on the Gradio-free shim" },
  { id: "custom", letter: "C", name: "Custom", blurb: "generated code, hand-editable" },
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
