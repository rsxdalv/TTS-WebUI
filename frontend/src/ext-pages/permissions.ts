import type { Page } from "../schema-ui/contract";
import type { ExtPageEntry } from "./types";

/** One kind of thing a page may do, as the permissions list draws it (a title, what it means, and the details under it). */
export type PermissionItem = {
  id: "page" | "api" | "host" | "code";
  title: string;
  detail: string;
  rows: { label: string; value: string; note?: string }[];
  /** How much it lets the page do, for marking it: "high" can send things to the app or runs its own code, "some" only reads. */
  power: "low" | "some" | "high";
};

/** What each `host:` capability does, in the words of the list; one this does not know is shown by its name. */
const HOST_WORDS: Record<string, string> = {
  "history.add": "Add to the page's history",
  "history.clear": "Empty the page's history",
  "state.patch": "Change the page's own settings",
  "state.reset": "Put the page's settings back to their start values",
  "text.split": "Split a text into lines for speech",
};

/** What the endpoint group says about who calls them and what is sent. Without the page file, either may. */
function apiDetail(fns: string[], hasLogic: boolean, page?: Page): string {
  if (!page) return hasLogic ? "The page may call these, and so may its own code, with whatever that sends." : "The page may call these.";
  const direct = fns.filter((fn) => page.calls.ext.includes(fn)).length;
  if (direct === fns.length) return "Sends the values of the page's settings.";
  if (direct) return `Sends the values of the page's settings.${hasLogic ? " Those marked “from its code only” send whatever the code builds." : ""}`;
  return hasLogic ? "Only its own code may call these, with whatever that sends." : "Approved for this page, which does not use them.";
}

/**
 * The same facts as describeApproval, grouped like a phone's permission list: what kind of thing, then the exact endpoints
 * or capabilities under it. It is what someone reads before installing a page, so it leaves nothing of that wording out.
 * `page` is the checked page file; without it (a list on a port that does not run pages) who calls what is not known.
 */
export function permissionItems(entry: ExtPageEntry, page?: Page): PermissionItem[] {
  const items: PermissionItem[] = [
    {
      id: "page",
      title: "Show its own page",
      detail: "The page is drawn from data the extension supplies and checked first. Its text and links cannot load anything from outside.",
      rows: [],
      power: "low",
    },
  ];
  const fns = Object.keys(entry.ext);
  if (fns.length) {
    items.push({
      id: "api",
      title: `Call ${fns.length === 1 ? "1 endpoint" : `${fns.length} endpoints`} of this app`,
      detail: apiDetail(fns, !!entry.logic, page),
      rows: fns.map((fn) => {
        const ep = entry.ext[fn];
        return {
          label: fn,
          value: `${ep.method ?? "POST"} ${ep.url}`,
          note: !page || page.calls.ext.includes(fn) ? "" : entry.logic ? "from its code only" : "not used by the page",
        };
      }),
      power: fns.some((fn) => (entry.ext[fn].method ?? "POST") !== "GET") ? "high" : "some",
    });
  }
  if (entry.permissions.host.length) {
    const known = entry.permissions.host.every((cap) => HOST_WORDS[cap]);
    items.push({
      id: "host",
      title: known ? "Change the page itself" : "Use abilities the app lends the page",
      detail: known ? "Touches only the page's own settings and history. Nothing leaves the page." : "Capabilities of the app that the page may use, by name.",
      rows: entry.permissions.host.map((cap) => ({ label: HOST_WORDS[cap] ?? `host:${cap}`, value: `host:${cap}` })),
      power: known ? "low" : "some",
    });
  }
  if (entry.logic) {
    const caps = entry.permissions.logic;
    items.push({
      id: "code",
      title: "Run its own code",
      detail: `JavaScript from the extension, in a sandbox with no network and no access to this app.${caps.length ? "" : " It may ask this app for nothing."}`,
      rows: [
        ...(page?.calls.logic.length ? [{ label: "Functions", value: page.calls.logic.join(", ") }] : []),
        ...caps.map((c) => ({
          label: c !== "ext.call" ? `May ask this app for ${c}` : fns.length ? "May call the endpoints above itself" : "May call endpoints (the record lists none)",
          value: c,
        })),
      ],
      power: "high",
    });
  }
  return items;
}

/** The few words for a card: one per kind of thing beyond showing a page, the powerful ones first. */
export function permissionSummary(items: PermissionItem[]): { id: PermissionItem["id"]; label: string; power: PermissionItem["power"] }[] {
  const rank = { high: 0, some: 1, low: 2 };
  const out = items
    .filter((i) => i.id !== "page")
    .map((i) => ({
      id: i.id,
      power: i.power,
      label:
        i.id === "api"
          ? `calls ${i.rows.length === 1 ? "1 endpoint" : `${i.rows.length} endpoints`}`
          : i.id === "code"
            ? "runs its own code"
            : i.power === "low"
              ? "changes its own page"
              : "uses app abilities",
    }))
    .sort((a, b) => rank[a.power] - rank[b.power]);
  return out.length ? out : [{ id: "page", label: "only shows a page", power: "low" }];
}
