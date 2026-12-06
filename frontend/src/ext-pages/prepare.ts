import { iframeSpawner } from "../sandbox/iframe";
import { createLogicHost } from "../sandbox/logicHost";
import { extCallCapability } from "../sandbox/capabilities";
import { checkPageJson, type Diagnostic, type Page } from "../schema-ui/contract";
import { HOST_CAPABILITIES, type PageOptions } from "../schema-ui/host";
import type { ExtPageEntry } from "./types";

export { describeApproval } from "./describe";
export type { ExtPageEntry } from "./types";

/** The most a page file or a logic file may be; Go checks it too. */
export const MAX_FILE_BYTES = 256 * 1024;

/** The capabilities the sandbox can offer a page's code. A name an entry approves that is not here does nothing. */
export const LOGIC_CAPABILITIES = ["ext.call"] as const;

export type Prepared =
  | { ok: true; page: Page; options: PageOptions; notes: string[] }
  | { ok: false; reasons: string[]; diagnostics: Diagnostic[] };

/**
 * Everything that must hold before an extension's page is drawn, in one place and without the network: the page passes
 * the compiler's own check as untrusted, it is about the page the record is for, it stays inside its own data, and it
 * uses only what the record approves. `fetchedLogic` is the text of the logic file, or undefined when there is none.
 */
export function prepareExtPage(entry: ExtPageEntry, json: unknown, fetchedLogic: string | undefined): Prepared {
  const checked = checkPageJson(json, { hostCapabilities: HOST_CAPABILITIES, trust: "untrusted" });
  if (!checked.ok || !checked.page) {
    const errors = checked.diagnostics.filter((d) => d.level === "error");
    return { ok: false, reasons: errors.slice(0, 5).map((d) => `${d.path ? d.path + ": " : ""}${d.message}`), diagnostics: checked.diagnostics };
  }
  const page = checked.page;
  const reasons: string[] = [];

  // The page's id names its saved state and its history: it must be the record's own, and its history must stay in
  // the record's namespace, so one page cannot read another's saved items (Chatterbox's, say).
  if (page.id !== entry.id) reasons.push(`the page says it is "${page.id}", the record is for "${entry.id}"`);
  if (page.history !== undefined && page.history !== entry.id && !page.history.startsWith(entry.id + ".")) {
    reasons.push(`the page keeps its history under "${page.history}", which is not its own`);
  }

  const approvedHost = new Set(entry.permissions.host);
  for (const cap of page.calls.host) if (!approvedHost.has(cap)) reasons.push(`the page uses host:${cap}, which was not approved`);
  for (const fn of page.calls.ext) if (!Object.prototype.hasOwnProperty.call(entry.ext, fn)) reasons.push(`the page calls ext:${fn}, and the record has no endpoint for it`);
  if (page.calls.logic.length && fetchedLogic === undefined) reasons.push("the page calls logic: functions, and the record has no logic file");
  if (reasons.length) return { ok: false, reasons, diagnostics: checked.diagnostics };

  const notes: string[] = [];
  const logicCaps = entry.permissions.logic.filter((c) => (LOGIC_CAPABILITIES as readonly string[]).includes(c));
  for (const c of entry.permissions.logic) if (!logicCaps.includes(c)) notes.push(`the record approves the capability "${c}", which this host does not have`);

  const resolveExt: PageOptions["resolveExt"] = (fn) => {
    if (!Object.prototype.hasOwnProperty.call(entry.ext, fn)) return undefined;
    const ep = entry.ext[fn];
    return { url: ep.url, method: ep.method ?? "POST", omit: ep.omit };
  };
  const options: PageOptions = {
    trust: "untrusted",
    // its own saved state, never another page's key
    persist: `ext-page.${entry.id}`,
    resolveExt,
    createLogic:
      fetchedLogic === undefined
        ? undefined
        : (p) =>
            createLogicHost({
              name: p.id,
              spawn: iframeSpawner(),
              expectFns: p.calls.logic,
              source: {
                code: fetchedLogic,
                permissions: logicCaps,
                // The record is the bound, not the page's markup: the user approved these endpoints, and the prompt lists
                // them all; code that reads its backend (a status, a list) names them itself.
                capabilities: { "ext.call": extCallCapability({ listed: Object.keys(entry.ext), resolveExt }) },
              },
            }),
  };
  return { ok: true, page, options, notes };
}
