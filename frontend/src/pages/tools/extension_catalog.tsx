import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ExternalLink, RefreshCw } from "lucide-react";
import { Template } from "../../components/Template";
import { ExtensionJsonPanel } from "../../components/ExtensionJsonPanel";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { Button } from "../../components/ui/button";
import { usePrivileges } from "../../functions/privileges";
import { installText } from "../../catalog/install";
import { ONLINE_CATALOG_URL, refreshCatalog, useCatalog } from "../../catalog/load";
import { errorText } from "../../functions/goData";
import { allExtensions, featuredExtensions, filterExtensions, findExtension } from "../../catalog/model";
import { categoryUpdate, parseParams, searchUpdate, withParams } from "../../catalog/params";
import { CatalogBrowser, type ViewMode } from "../../catalog/ui";
import type { Catalog, Extension } from "../../catalog/types";

/** The id of the "Add from JSON" section: /tools/extension-catalog#add-from-json opens the page there. */
export const ADD_FROM_JSON_ID = "add-from-json";

const NO_CATALOG: Catalog = { groups: {}, decorators: [], broken: [] };

/**
 * The extension catalog, drawn here from the Go side's copy of it (the catalog's data, fetched and kept by the app),
 * and under it "Add from JSON": an entry's Install button hands it to that panel as a preview, and an entry pasted by
 * hand takes the same steps (check it, add it to extensions.external.json, install it). Adding and installing run
 * code from that JSON, so they stay behind the panel's buttons. The search, category and open entry are in the address
 * (?search=, ?category=, ?extension=), as in the online catalog.
 */
const ExtensionCatalogPage = () => {
  const privileges = usePrivileges();
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const { state, reload } = useCatalog();
  const params = React.useMemo(() => parseParams(search), [search]);
  const section = React.useRef<HTMLElement>(null);
  const [query, setQuery] = React.useState(params.search);
  const [view, setView] = React.useState<ViewMode>("grid");
  const [hideBuiltins, setHideBuiltins] = React.useState(true);
  const [text, setText] = React.useState("");
  const [signal, setSignal] = React.useState(0);
  const [refreshing, setRefreshing] = React.useState(false);
  const [refreshNote, setRefreshNote] = React.useState<{ ok: boolean; text: string } | null>(null);

  const refresh = async () => {
    setRefreshing(true);
    setRefreshNote(null);
    try {
      const r = await refreshCatalog();
      setRefreshNote({ ok: true, text: r.changed ? "The catalog was updated." : "The catalog is up to date." });
      reload();
    } catch (e) {
      setRefreshNote({ ok: false, text: `The catalog could not be fetched: ${errorText(e)}` });
    } finally {
      setRefreshing(false);
    }
  };

  const catalog = state.status === "ready" ? state.catalog : NO_CATALOG;
  const entries = React.useMemo(
    () => filterExtensions(catalog, { category: params.category, search: query, hideBuiltins }),
    [catalog, params.category, query, hideBuiltins]
  );
  const featured = React.useMemo(() => featuredExtensions(catalog, hideBuiltins), [catalog, hideBuiltins]);
  const selected = React.useMemo(
    () => (params.extension ? findExtension(catalog, params.extension) : null),
    [catalog, params.extension]
  );

  const go = (updates: Record<string, string | null>) =>
    navigate({ search: withParams(search, updates), hash }, { replace: true });

  // The entry the Install button hands over arrives in a section below the list: bring it into view. The link with
  // the #add-from-json hash does the same on load.
  React.useEffect(() => {
    if (signal || hash === `#${ADD_FROM_JSON_ID}`) section.current?.scrollIntoView({ block: "start" });
  }, [signal, hash]);

  const install = (e: Extension) => {
    setText(installText(e));
    setSignal((n) => n + 1);
    go({ extension: null });
  };

  return (
    <Template title="Extension Catalog">
      <div className="flex w-full flex-col gap-4 p-4">
        <p className="text-sm">
          Find an extension and press Install: it appears under{" "}
          <a className="underline" href={`#${ADD_FROM_JSON_ID}`}>
            Add from JSON
          </a>
          , where you can add it to <code>extensions.external.json</code> and install it.
        </p>
        <PrivilegeNotice privileges={privileges} what="Installing extensions" />

        <CatalogBrowser
          entries={entries}
          featured={featured}
          broken={catalog.broken}
          loading={state.status === "loading"}
          error={state.status === "error" ? `The catalog could not be read: ${state.error}` : undefined}
          query={query}
          onQuery={(q) => {
            setQuery(q);
            go(searchUpdate(q));
          }}
          category={params.category}
          onCategory={(c) => go(categoryUpdate(c))}
          view={view}
          onView={setView}
          hideBuiltins={hideBuiltins}
          onHideBuiltins={setHideBuiltins}
          selected={selected}
          onSelect={(e) => go({ extension: e?.package_name ?? null })}
          onInstall={install}
        />

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground" data-testid="catalog-source">
          {state.status === "ready" && (
            <span>
              {allExtensions(catalog, false).length} entries
              {catalog.source ? <> from {catalog.source}</> : null}
              {catalog.fetchedAt ? <>, fetched {new Date(catalog.fetchedAt).toLocaleString()}</> : null}.
            </span>
          )}
          <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing} data-testid="catalog-refresh">
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Fetching…" : "Update from GitHub"}
          </Button>
          {refreshNote && (
            <span
              className={refreshNote.ok ? "text-green-700 dark:text-green-400" : "text-destructive"}
              role="status"
              data-testid="catalog-refresh-note"
            >
              {refreshNote.text}
            </span>
          )}
          <a className="inline-flex items-center gap-1 underline" href={ONLINE_CATALOG_URL} target="_blank" rel="noreferrer">
            Open the online catalog
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <section
          id={ADD_FROM_JSON_ID}
          ref={section}
          className="flex scroll-mt-4 flex-col gap-2 rounded-md border bg-background p-4"
          data-testid="add-from-json"
        >
          <h2 className="text-lg font-semibold">Add from JSON</h2>
          <p className="text-sm text-muted-foreground">
            Paste one extension JSON object, or an array of them (an entry from the catalog, or your own). They are
            checked and previewed first; then they can be added to <code>extensions.external.json</code> and installed
            right away.
          </p>
          <ExtensionJsonPanel text={text} setText={setText} previewSignal={signal} />
        </section>
      </div>
    </Template>
  );
};

export default ExtensionCatalogPage;
