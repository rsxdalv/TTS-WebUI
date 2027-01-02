import type { ExtResolver } from "../schema-ui/host";
import { gradioFetch } from "../functions/gradioProgress";
import type { Capability } from "./host";
import type { Json } from "./protocol";

/**
 * `ext.call`: the logic asks for one of the page's own `ext:` functions. The sandbox has no network, so this is how it
 * gets data from the extension's backend (a list of voices, a model's settings). It can call only what the page
 * lists in `calls.ext`, at the endpoint the host maps that name to, as the page itself would: the logic cannot name a URL.
 *
 *   const voices = await ctx.cap("ext.call", { fn: "voices", body: { model: "v2" } });
 *
 * The answer is the endpoint's JSON as it is: an envelope is not applied (return it from the function if the page
 * should apply it).
 */
export function extCallCapability(opts: {
  /** The page's `calls.ext`. */
  listed: readonly string[];
  resolveExt: ExtResolver;
  fetch?: typeof fetch;
}): Capability {
  return async (args) => {
    const a = args as { fn?: unknown; body?: unknown } | null;
    const fn = typeof a?.fn === "string" ? a.fn : "";
    if (!opts.listed.includes(fn)) throw new Error(`the page does not list ext:${fn}`);
    const ep = opts.resolveExt(fn);
    if (!ep) throw new Error(`no endpoint for ext:${fn}`);
    const method = ep.method ?? "POST";
    const body = a?.body && typeof a.body === "object" && !Array.isArray(a.body) ? (a.body as Record<string, Json>) : {};
    const sent = Object.fromEntries(Object.entries(body).filter(([k]) => !(ep.omit ?? []).includes(k)));
    const res = await (opts.fetch ?? gradioFetch)(ep.url, { method, body: method === "GET" ? undefined : JSON.stringify(sent), headers: method === "GET" ? undefined : { "Content-Type": "application/json" } });
    const text = await res.text();
    if (!res.ok) {
      // the host answers an error as {"error": "..."}; its words ("cancelled", "the model is not installed") are what the code needs
      let said = "";
      try {
        const j = JSON.parse(text) as { error?: unknown };
        if (typeof j.error === "string") said = j.error.slice(0, 300);
      } catch {
        // not JSON: the status line will do
      }
      throw new Error(`ext:${fn}: ${said || `${res.status} ${res.statusText}`.trim()}`);
    }
    return text ? (JSON.parse(text) as Json) : null;
  };
}
