import { extCallCapability } from "../sandbox/capabilities";
import { iframeSpawner } from "../sandbox/iframe";
import { createLogicHost } from "../sandbox/logicHost";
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
  // runs its logic in the sandbox: pages/logic-demo.logic.js
  "logic-demo": {
    trust: "trusted",
    resolveExt: endpoints({ privileges: { url: "/api/go-data/privileges", method: "GET" } }),
  },
};

// A page's sandboxed logic (lane B) is `pages/<id>.logic.js` next to its JSON: the page names the functions it calls,
// and the host decides where their code comes from. Bundled, so the code is the app's own; a page an extension
// serves will name its file in its manifest, with the permissions the user approved.
const logicFiles = import.meta.glob<string>("./pages/*.logic.js", { query: "?raw", import: "default", eager: true });

export type BundledPage = { load: () => Promise<unknown>; options: PageOptions };

export function bundledPage(id: string): BundledPage | undefined {
  const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
  const key = `./pages/${id}.json`;
  if (!own(files, key) || !own(OPTIONS, id)) return undefined;
  const base = OPTIONS[id];
  const logicKey = `./pages/${id}.logic.js`;
  if (!own(logicFiles, logicKey) || base.createLogic) return { load: () => files[key]().then((m) => m.default), options: base };
  const code = logicFiles[logicKey];
  const options: PageOptions = {
    ...base,
    createLogic: (page) =>
      createLogicHost({
        name: page.id,
        spawn: iframeSpawner(),
        expectFns: page.calls.logic,
        source: {
          code,
          // the logic may ask the backend only for what the page lists, so there is nothing to grant without any ext call
          permissions: page.calls.ext.length ? ["ext.call"] : [],
          capabilities: { "ext.call": extCallCapability({ listed: page.calls.ext, resolveExt: base.resolveExt }) },
        },
      }),
  };
  return { load: () => files[key]().then((m) => m.default), options };
}
