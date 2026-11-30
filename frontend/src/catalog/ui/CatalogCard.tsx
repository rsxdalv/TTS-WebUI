import { Award, Check, Cpu, Star } from "lucide-react";
import { Badge } from "../../components/ui/badge";
import { cn } from "../../lib/utils";
import type { Extension } from "../types";
import { categoryLabel, type ViewMode } from "./types";

/** The marks of an entry: featured, runs in its own venv, recommended, installed. */
function Marks({ entry }: { entry: Extension }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
      {entry.featured && <Award className="h-4 w-4 text-primary" aria-label="Featured" />}
      {entry.proxy === "native" && <Cpu className="h-4 w-4" aria-label="Runs in its own environment" />}
      {entry.recommended && <Star className="h-4 w-4 text-primary" aria-label="Recommended" />}
      {entry.installed && (
        <span className="flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
          <Check className="h-3.5 w-3.5" aria-hidden />
          Installed
        </span>
      )}
    </span>
  );
}

/** One catalog entry as a card (grid) or a row (list). The whole card opens the entry. */
export function CatalogCard({
  entry,
  view,
  onOpen,
}: {
  entry: Extension;
  view: ViewMode;
  onOpen: (entry: Extension) => void;
}) {
  const list = view === "list";
  return (
    <button
      type="button"
      data-testid={`catalog-card-${entry.package_name}`}
      onClick={() => onOpen(entry)}
      className={cn(
        "flex w-full gap-2 rounded-xl border bg-card p-4 text-left text-card-foreground shadow-xs transition-shadow hover:border-primary hover:shadow-md",
        list ? "flex-col sm:flex-row sm:items-center sm:gap-4" : "h-full flex-col"
      )}
    >
      <div className={cn("flex min-w-0 flex-col gap-1", list ? "sm:flex-1" : "flex-1")}>
        <div className="flex items-start justify-between gap-2">
          <h3 className={cn("font-semibold leading-tight", list ? "text-base" : "text-lg")}>{entry.name}</h3>
          {!list && <Marks entry={entry} />}
        </div>
        <p className={cn("text-sm text-muted-foreground", list ? "line-clamp-2" : "line-clamp-3")}>{entry.description}</p>
      </div>
      <div className={cn("flex items-center gap-3 text-xs text-muted-foreground", list ? "sm:shrink-0" : "justify-between pt-1")}>
        {entry.extension_author && <span>by {entry.extension_author}</span>}
        <Badge variant="secondary" className="text-xs">
          {categoryLabel(entry.extension_class)}
        </Badge>
        {list && <Marks entry={entry} />}
      </div>
    </button>
  );
}
