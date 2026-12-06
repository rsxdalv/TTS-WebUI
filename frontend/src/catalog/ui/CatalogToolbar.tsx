import { Grid3x3, List, Search } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { CATEGORIES } from "../model";
import type { ViewMode } from "./types";

/** Search, the category tabs, grid or list, "hide built-ins" and the count. Controlled: it holds no state. */
export function CatalogToolbar({
  query,
  onQuery,
  category,
  onCategory,
  view,
  onView,
  hideBuiltins,
  onHideBuiltins,
  count,
}: {
  query: string;
  onQuery: (q: string) => void;
  category: string;
  onCategory: (c: string) => void;
  view: ViewMode;
  onView: (v: ViewMode) => void;
  hideBuiltins: boolean;
  onHideBuiltins: (hide: boolean) => void;
  count: number;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="relative max-w-xl flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Search extensions by name, description, class or author"
            aria-label="Search extensions"
            className="pl-9"
            data-testid="catalog-search"
          />
        </div>
        <Button variant={view === "grid" ? "default" : "outline"} size="icon" aria-label="Grid" aria-pressed={view === "grid"} onClick={() => onView("grid")}>
          <Grid3x3 className="h-4 w-4" />
        </Button>
        <Button variant={view === "list" ? "default" : "outline"} size="icon" aria-label="List" aria-pressed={view === "list"} onClick={() => onView("list")}>
          <List className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Category">
        {CATEGORIES.map((t) => (
          <Button
            key={t.key}
            role="tab"
            aria-selected={category === t.key}
            variant={category === t.key ? "default" : "outline"}
            size="sm"
            onClick={() => onCategory(t.key)}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-4 text-sm text-muted-foreground">
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={hideBuiltins} onChange={(e) => onHideBuiltins(e.target.checked)} className="h-4 w-4" />
          Hide built-in extensions
        </label>
        <span data-testid="catalog-count">
          {count} extension{count === 1 ? "" : "s"}
        </span>
      </div>
    </div>
  );
}
