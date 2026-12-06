import { Award } from "lucide-react";
import { cn } from "../../lib/utils";
import { CatalogCard } from "./CatalogCard";
import { CatalogDetail } from "./CatalogDetail";
import { CatalogToolbar } from "./CatalogToolbar";
import type { Extension } from "../types";
import type { ViewMode } from "./types";

type Props = {
  /** The entries to list, already filtered by category, search and built-ins (the behavior piece's code does that). */
  entries: Extension[];
  /** Shown above the list when there is no search and the category is All. */
  featured: Extension[];
  /** Entries the catalog knows do not work; shown apart, collapsed. */
  broken?: Extension[];
  /** null while the catalog loads. */
  loading?: boolean;
  /** Why the catalog could not be read, if it could not. */
  error?: string;
  query: string;
  onQuery: (q: string) => void;
  category: string;
  onCategory: (c: string) => void;
  view: ViewMode;
  onView: (v: ViewMode) => void;
  hideBuiltins: boolean;
  onHideBuiltins: (hide: boolean) => void;
  /** The entry opened in the detail dialog, or null. */
  selected: Extension | null;
  onSelect: (entry: Extension | null) => void;
  onInstall: (entry: Extension) => void;
};

const grid = "grid gap-3 sm:grid-cols-2 xl:grid-cols-3";

function Entries({
  list,
  view,
  onOpen,
}: {
  list: Extension[];
  view: ViewMode;
  onOpen: (e: Extension) => void;
}) {
  return (
    <div className={cn(view === "grid" ? grid : "flex flex-col gap-2")}>
      {list.map((e) => (
        <CatalogCard key={e.package_name} entry={e} view={view} onOpen={onOpen} />
      ))}
    </div>
  );
}

/** The catalog page's body: toolbar, a featured row, the list, the broken ones and the detail dialog. Holds no state. */
export function CatalogBrowser(p: Props) {
  const browsing = p.query.trim() === "" && p.category === "all";
  const showFeatured = browsing && p.featured.length > 0;
  return (
    <div className="flex flex-col gap-4" data-testid="catalog-browser">
      <CatalogToolbar
        query={p.query}
        onQuery={p.onQuery}
        category={p.category}
        onCategory={p.onCategory}
        view={p.view}
        onView={p.onView}
        hideBuiltins={p.hideBuiltins}
        onHideBuiltins={p.onHideBuiltins}
        count={p.entries.length}
      />

      {p.error && (
        <p className="rounded-md border border-destructive/50 p-3 text-sm text-destructive" data-testid="catalog-error">
          {p.error}
        </p>
      )}
      {p.loading && <p className="text-sm text-muted-foreground">Loading the catalog…</p>}

      {showFeatured && (
        <section className="flex flex-col gap-2" aria-label="Featured">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <Award className="h-4 w-4 text-primary" aria-hidden />
            Featured
          </h2>
          <Entries list={p.featured} view="grid" onOpen={p.onSelect} />
        </section>
      )}

      {!p.loading && !p.error && p.entries.length === 0 ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground" data-testid="catalog-empty">
          {p.query.trim() ? <>Nothing matches “{p.query.trim()}”.</> : "Nothing in this category."}
        </p>
      ) : (
        <Entries list={p.entries} view={p.view} onOpen={p.onSelect} />
      )}

      {!!p.broken?.length && (
        <details className="rounded-md border p-3" data-testid="catalog-broken">
          <summary className="cursor-pointer text-sm font-medium">
            Known not to work ({p.broken.length})
          </summary>
          <p className="py-2 text-sm text-muted-foreground">
            The catalog lists these as broken. They can still be opened, but installing one may fail.
          </p>
          <Entries list={p.broken} view="list" onOpen={p.onSelect} />
        </details>
      )}

      <CatalogDetail
        entry={p.selected}
        onClose={() => p.onSelect(null)}
        onInstall={p.onInstall}
      />
    </div>
  );
}
