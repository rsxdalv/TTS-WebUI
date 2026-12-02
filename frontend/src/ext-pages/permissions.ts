import type { Page } from "../schema-ui/contract";
import type { ExtPageEntry } from "./types";

/** One kind of thing a page may do, as the permissions list draws it (a title, what it means, and the details under it). */
export type PermissionItem = {
  id: "page" | "api" | "host" | "code";
  title: string;
  detail: string;
  rows: { label: string; value: string; note?: string }[];
};

/** What each `host:` capability does, in the words of the list; one this does not know is shown by its name. */
const HOST_WORDS: Record<string, string> = {
  "history.add": "Add to the page's history",
  "history.clear": "Empty the page's history",
  "state.patch": "Change the page's own settings",
  "state.reset": "Put the page's settings back to their start values",
  "text.split": "Split a text into lines for speech",
};

/**
 * The same facts as describeApproval, grouped like a phone's permission list: what kind of thing, then the exact endpoints
 * or capabilities under it. describeApproval stays the install prompt's wording; this is for the page of the engine.
 */
export function permissionItems(entry: ExtPageEntry, page?: Page): PermissionItem[] {
  const items: PermissionItem[] = [
    {
      id: "page",
      title: "Show its own page",
      detail: "The page is drawn from data the extension supplies and checked first. Its text and links cannot load anything from outside.",
      rows: [],
    },
  ];
  const fns = Object.keys(entry.ext);
  if (fns.length) {
    const sends = fns.some((fn) => page?.calls.ext.includes(fn));
    items.push({
      id: "api",
      title: `Call ${fns.length === 1 ? "1 endpoint" : `${fns.length} endpoints`} of this app`,
      detail: sends ? "Sends the values of the page's settings." : "Only its own code may call these.",
      rows: fns.map((fn) => {
        const ep = entry.ext[fn];
        return {
          label: fn,
          value: `${ep.method ?? "POST"} ${ep.url}`,
          note: page?.calls.ext.includes(fn) ? "" : entry.logic ? "from its code only" : "not used by the page",
        };
      }),
    });
  }
  if (entry.permissions.host.length) {
    items.push({
      id: "host",
      title: "Change the page itself",
      detail: "Touches only the page's own settings and history. Nothing leaves the page.",
      rows: entry.permissions.host.map((cap) => ({ label: HOST_WORDS[cap] ?? `host:${cap}`, value: `host:${cap}` })),
    });
  }
  if (entry.logic) {
    const caps = entry.permissions.logic;
    items.push({
      id: "code",
      title: "Run its own code",
      detail: "JavaScript from the extension, in a sandbox with no network and no access to this app.",
      rows: [
        ...(page?.calls.logic.length ? [{ label: "Functions", value: page.calls.logic.join(", ") }] : []),
        ...caps.map((c) => ({ label: c === "ext.call" ? "May call the endpoints above itself" : `May ask this app for ${c}`, value: c })),
      ],
    });
  }
  return items;
}
