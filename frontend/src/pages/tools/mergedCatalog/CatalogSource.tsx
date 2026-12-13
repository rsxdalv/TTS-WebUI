import React from "react";
import { RefreshCw } from "lucide-react";
import { Button, kit } from "../../../components/kit";
import { refreshCatalog } from "../../../catalog/load";
import type { Catalog } from "../../../catalog/types";
import { allExtensions } from "../../../catalog/model";
import { errorText } from "../../../functions/goData";
import { cn } from "../../../lib/utils";

/** Where the extension catalog in this list came from, a way to fetch it again, and the entries known not to work. */
export function CatalogSource({ catalog, reload }: { catalog: Catalog | null; reload: () => void }) {
  const [refreshing, setRefreshing] = React.useState(false);
  const [note, setNote] = React.useState<{ ok: boolean; text: string } | null>(null);

  const refresh = async () => {
    setRefreshing(true);
    setNote(null);
    try {
      const r = await refreshCatalog();
      setNote({ ok: true, text: r.changed ? "The catalog was updated." : "The catalog is up to date." });
      reload();
    } catch (e) {
      setNote({ ok: false, text: `The catalog could not be fetched: ${errorText(e)}` });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="flex flex-col gap-2" data-testid="catalog-source">
      <div className={cn("flex flex-wrap items-center gap-3 text-xs", kit.muted)}>
        {catalog && (
          <span>
            {allExtensions(catalog, false).length} catalog entries
            {catalog.source ? <> from {catalog.source}</> : null}
            {catalog.fetchedAt ? <>, fetched {new Date(catalog.fetchedAt).toLocaleString()}</> : null}.
          </span>
        )}
        <Button size="sm" onClick={refresh} disabled={refreshing} data-testid="catalog-refresh">
          <RefreshCw className={`mr-1 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "Fetching…" : "Update from GitHub"}
        </Button>
        {note && (
          <span className={note.ok ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"} role="status" data-testid="catalog-refresh-note">
            {note.text}
          </span>
        )}
      </div>
    </div>
  );
}
