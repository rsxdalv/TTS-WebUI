import type { Route } from "../Header";

/**
 * Whether a menu link is the page being shown. `asPath` is the path with its search string. A link with a
 * search string (/page?id=..., say) is the page when the path is the same and every
 * parameter of the link is in the address; a link without one is the page whatever the address's search string.
 * A link with a #fragment is a folder anchor, not a page.
 */
export const sameLocation = (href: string, asPath: string): boolean => {
  if (href.includes("#")) return false;
  const [hp, hq = ""] = href.split("?");
  const [cp, cq = ""] = asPath.split("#")[0].split("?");
  if (hp !== cp) return false;
  const current = new URLSearchParams(cq);
  for (const [k, v] of new URLSearchParams(hq)) if (current.get(k) !== v) return false;
  return true;
};

/** The route is the page, or holds it somewhere below. */
export const contains = (r: Route, asPath: string): boolean =>
  sameLocation(r.href, asPath) || !!r.subroutes?.some((s) => contains(s, asPath));

/**
 * The route is the page and nothing below it is: when an entry and one of its own links open the same address (Kitten TTS and
 * its "Python · Gradio tab"), the one deepest in the menu is the highlighted one. A link also gives way to a more
 * exact one elsewhere (`yieldsTo`: "Transcribe (ONNX)" to the link of the model that is chosen).
 */
export const isCurrent = (r: Route, asPath: string): boolean =>
  sameLocation(r.href, asPath) &&
  !r.subroutes?.some((s) => contains(s, asPath)) &&
  !r.yieldsTo?.some((h) => sameLocation(h, asPath));
