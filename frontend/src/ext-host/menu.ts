import type { Route } from "../components/Header";
import type { ExtPage } from "./registry";

/**
 * The sidebar entries of the add-on pages: under the top-level entry whose text
 * is the page's `group` when there is one, else at the end of the menu (before
 * nothing else moves).
 */
export const withExtPages = (routes: Route[], pages: ExtPage[]): Route[] => {
  const withNav = pages.filter((p) => p.nav);
  if (!withNav.length) return routes;
  const entry = (p: ExtPage): Route => ({ href: p.path.replace(/\/\*$/, ""), text: p.nav!.label });
  const grouped = new Map<string, Route[]>();
  const loose: Route[] = [];
  for (const p of withNav) {
    const g = p.nav!.group;
    if (!g) loose.push(entry(p));
    else grouped.set(g, [...(grouped.get(g) ?? []), entry(p)]);
  }
  const next = routes.map((r) =>
    typeof r.text === "string" && grouped.has(r.text)
      ? { ...r, subroutes: [...(r.subroutes ?? []), ...grouped.get(r.text)!] }
      : r
  );
  // A group nobody has (the page names a group the menu lacks) falls back to the end.
  const known = new Set(routes.map((r) => (typeof r.text === "string" ? r.text : "")));
  for (const [g, list] of grouped) if (!known.has(g)) loose.push(...list);
  return [...next, ...loose];
};
