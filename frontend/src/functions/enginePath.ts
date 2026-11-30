/**
 * The address of an engine's page (the extension's Gradio tab and its install controls).
 *
 * Every extension package is `tts_webui_extension.<name>`. The dot cannot be in the last segment of a path: the
 * packaged server answers 404 for a path whose last segment has one (it takes it for a missing asset), so the
 * path carries the name only: /tools/engine/kitten_tts. A package that does not fit (another prefix, a dot in the
 * name) keeps the query form /tools/engine?pkg=<package>, which the page still reads.
 */
export const ENGINE_PREFIX = "tts_webui_extension.";
export const ENGINE_PATH = "/tools/engine";

const SLUG = /^[A-Za-z0-9_]+$/;

export const enginePageHref = (pkg: string): string => {
  const rest = pkg.startsWith(ENGINE_PREFIX) ? pkg.slice(ENGINE_PREFIX.length) : "";
  return SLUG.test(rest) ? `${ENGINE_PATH}/${rest}` : `${ENGINE_PATH}?pkg=${encodeURIComponent(pkg)}`;
};

/** The package a page address names: the path's name, else the query's package ("" for neither). */
export const enginePkgOf = (slug: string | undefined, queryPkg: string | null | undefined): string =>
  slug ? ENGINE_PREFIX + slug : (queryPkg ?? "");
