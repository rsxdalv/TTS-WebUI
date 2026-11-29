import type { ExtEndpoint, PageOptions } from "./host";

/**
 * The pages that ship with the app: compiled JSON in ./pages (built from the .tsx next to it with
 * `node packages/ui-json/bin/ui-json.mjs`), and what the host decides for each: where its `ext:` functions go and
 * which settings it shares. A page an extension serves will bring its own endpoints instead (not built yet).
 */
const files = import.meta.glob<{ default: unknown }>("./pages/*.json");

const endpoints =
  (table: Record<string, ExtEndpoint>) =>
  (fn: string): ExtEndpoint | undefined =>
    Object.prototype.hasOwnProperty.call(table, fn) ? table[fn] : undefined;

// The app's own Chatterbox engine answers with the history item itself, and takes no `use_random_seed`.
const engine = (route: string): ExtEndpoint => ({ url: `/api/gradio/${route}`, method: "POST", legacy: true, omit: ["use_random_seed"] });

const OPTIONS: Record<string, PageOptions> = {
  chatterbox: {
    // the built-in page's key: the two pages share settings and history
    persist: "chatterboxParams.v3",
    trust: "trusted",
    resolveExt: endpoints({ generate: engine("chatterbox_tts"), unload_model: { ...engine("chatterbox_unload_model"), legacy: false } }),
  },
  demo: {
    trust: "trusted",
    resolveExt: endpoints({ privileges: { url: "/api/go-data/privileges", method: "GET" } }),
  },
};

export type BundledPage = { load: () => Promise<unknown>; options: PageOptions };

export function bundledPage(id: string): BundledPage | undefined {
  const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
  const key = `./pages/${id}.json`;
  if (!own(files, key) || !own(OPTIONS, id)) return undefined;
  return { load: () => files[key]().then((m) => m.default), options: OPTIONS[id] };
}
