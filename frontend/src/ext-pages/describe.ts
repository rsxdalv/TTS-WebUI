import type { Page } from "../schema-ui/contract";
import type { ExtPageEntry } from "./types";

/** What the page can do, as lines for the install prompt and the list: the one place this is worded. */
export function describeApproval(entry: ExtPageEntry, page?: Page): string[] {
  const lines: string[] = [];
  lines.push("Draws a page from data the extension supplies; the page is checked, and its text and links cannot load anything from outside.");
  const fns = Object.keys(entry.ext);
  for (const fn of fns) {
    const ep = entry.ext[fn];
    lines.push(`Calls ${ep.method ?? "POST"} ${ep.url} (as ext:${fn}) with the values of the page's settings.`);
  }
  for (const cap of entry.permissions.host) lines.push(`Uses the host capability host:${cap}.`);
  if (entry.logic) {
    const caps = entry.permissions.logic;
    lines.push(
      `Runs JavaScript from the extension in a sandbox with no network and no access to this app${page?.calls.logic.length ? ` (functions: ${page.calls.logic.join(", ")})` : ""}.` +
        (caps.length ? ` The code may ask this app for: ${caps.join(", ")}.` : " It may ask this app for nothing.")
    );
  }
  return lines;
}
