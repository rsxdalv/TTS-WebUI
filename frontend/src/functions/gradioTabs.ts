import React from "react";
import { goGetJson } from "./goData";

/**
 * The tabs the Gradio UI used to have, read from the extension catalog the Go
 * core serves: a group per top-level tab ("💬 Text-to-Speech") with the
 * extensions of that class inside it ("Kokoro", "Bark", ...). The Gradio
 * host is gone; what is left is the list of engines by package and name (the
 * GPU memory list) and the old /gradio/<group>/<tab> addresses, which
 * redirect to the engine page.
 *
 * An extension that runs as its own process ("proxy": "native", installed or
 * not) carries its package name.
 */
export type GradioTab = {
  label: string;
  slug: string;
  children: GradioTab[];
  /** Set for an extension that runs in its own venv: its package name. */
  pkg?: string;
  /** Status of the entry from the catalog: "unstable", "early-access", "planned", "mac", "onnx", "no-python", "uv". */
  tags?: string[];
};

/** "💬 Text-to-Speech" -> "text-to-speech"; the same words Gradio's head script matches on. */
export const tabSlug = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/ /g, "-");

/**
 * The top-level groups, in the order Gradio used to build its tabs (it builds
 * none any more): the
 * extension_class of the catalog and the title the group had. A class that is
 * not here has no menu group: audiocpp, and "extensions" and "settings", whose
 * pages are React pages now (Tools menu).
 */
const GROUPS: { cls: string; label: string }[] = [
  { cls: "text-to-speech", label: "💬 Text-to-Speech" },
  { cls: "speech-to-text", label: "🎤 Speech-to-Text" },
  { cls: "audio-music-generation", label: "🎼 Audio & Music" },
  { cls: "audio-conversion", label: "🎙️ Transform" },
  { cls: "conversational-ai", label: "🤖 Conversational AI" },
  { cls: "outputs", label: "📁 Outputs" },
  { cls: "tools", label: "🔧 Tools" },
  { cls: "tutorials", label: "📚 Tutorials" },
];

type CatalogEntry = {
  package_name: string;
  name: string;
  proxy?: string;
  extension_class?: string;
  /** A React page replaces the entry's Gradio tab (extensions.json "react_page"). */
  react_page?: string;
  tags?: string[];
};

/** The catalog marks an engine that runs in its own venv with a "(uv)" ending its name: the name without it, and the badge for it. */
const UV_SUFFIX = /\s*\(uv\)\s*$/i;
export const withoutUv = (name: string): string => name.replace(UV_SUFFIX, "");

const unique = (tabs: GradioTab[]): GradioTab[] => {
  const seen = new Map<string, number>();
  return tabs.map((t) => {
    const n = (seen.get(t.slug) ?? 0) + 1;
    seen.set(t.slug, n);
    return n === 1 ? t : { ...t, slug: `${t.slug}-${n}` };
  });
};

/** The two levels of tabs for a catalog list; a group with no extension is left out, like Gradio does. */
export const tabsFromCatalog = (catalog: CatalogEntry[]): GradioTab[] =>
  GROUPS.flatMap(({ cls, label }) => {
    const children = unique(
      catalog
        .filter((e) => e.extension_class === cls && !e.react_page && tabSlug(e.name || ""))
        .map((e) => {
          // the slug keeps the catalog's full name, so the links of an engine do not change with its label
          const tags = [...(e.tags ?? []), ...(UV_SUFFIX.test(e.name) && !e.tags?.includes("uv") ? ["uv"] : [])];
          return {
            label: withoutUv(e.name),
            slug: tabSlug(e.name),
            children: [],
            ...(e.proxy === "native" ? { pkg: e.package_name } : {}),
            ...(tags.length ? { tags } : {}),
          };
        })
    );
    return children.length ? [{ label, slug: tabSlug(label), children }] : [];
  });

/** One request per page load; a failure is asked again by the next page. */
let pending: Promise<GradioTab[]> | null = null;
const askOnce = (): Promise<GradioTab[]> => {
  if (!pending) {
    pending = goGetJson<CatalogEntry[]>("/api/go-data/extensions/interface").then(tabsFromCatalog);
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
};

/** The tab tree, or null while unknown (not asked, loading, or the Go server did not answer). */
export const useGradioTabs = (enabled = true): GradioTab[] | null => {
  const [tabs, setTabs] = React.useState<GradioTab[] | null>(null);
  React.useEffect(() => {
    if (!enabled) return;
    let live = true;
    askOnce()
      .then((t) => live && setTabs(t))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [enabled]);
  return tabs;
};
