/**
 * The address of a Python engine's page (the extension's manager and its Gradio page): /python/<name>, and the
 * list of them at /python.
 *
 * Every extension package is `tts_webui_extension.<name>`. The dot cannot be in the last segment of a path: the
 * packaged server answers 404 for a path whose last segment has one (it takes it for a missing asset), so the
 * path carries the name only: /python/kitten_tts. A package with another prefix keeps all of its name, dots
 * written as "~" and a "~" in front: /python/~other~pkg (nothing outside the extension prefix exists yet).
 */
export const ENGINE_PREFIX = "tts_webui_extension.";
export const ENGINES_PATH = "/python";

const SLUG = /^[A-Za-z0-9_]+$/;

export const enginePageHref = (pkg: string): string => {
  const rest = pkg.startsWith(ENGINE_PREFIX) ? pkg.slice(ENGINE_PREFIX.length) : "";
  const slug = SLUG.test(rest) ? rest : "~" + pkg.replace(/\./g, "~");
  return `${ENGINES_PATH}/${encodeURIComponent(slug)}`;
};

/** The package a path segment names (react-router gives it decoded). "" for none. */
export const enginePkgOfSlug = (slug: string | undefined): string =>
  !slug ? "" : slug.startsWith("~") ? slug.slice(1).replace(/~/g, ".") : ENGINE_PREFIX + slug;

/** The package an engine link (a menu href) opens: "" for a link that is not an engine's page. */
export const enginePkgOfHref = (href: string): string => {
  const m = /^\/python\/([^/?#]+)\/?(?:[?#]|$)/.exec(href);
  if (!m) return "";
  try {
    return enginePkgOfSlug(decodeURIComponent(m[1]));
  } catch {
    return "";
  }
};
