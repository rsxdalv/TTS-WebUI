import { Image as ImageIcon, LayoutGrid, Plus, Search, X } from "lucide-react";
import React from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../../components/ui/popover";
import { Template } from "../../components/Template";
import { cn } from "../../lib/utils";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { GenerationRaw } from "../../types/Generation";
import { GenerationCard } from "./GenerationCard";
import { groupByDay, modelOf, searchTextOf, titleOf } from "./generationView";

type Page = { items: GenerationRaw[]; total: number; next: string | null };

const PAGE_SIZE = 50;

/** The names the menu uses for the two built-in collections. */
const collectionTitle = (c: string) =>
  c === "outputs" ? "History" : c === "favorites" ? "Favorites" : c.replace(/^collections\//, "");

/**
 * The History, for a long history. /outputs/<name> asks for every generation at
 * once and draws all of them; this page asks Go for PAGE_SIZE at a time
 * (/api/go-data/outputs-page/<name>, which lists folders by the timestamp in
 * their name and opens only the ones it sends) and asks for the next page when
 * the end of the list scrolls into view.
 *
 * The collection is in the address: /outputs/outputs, /outputs/favorites or
 * /outputs/collections/<name>; the pills list the same collections as the
 * Gradio History tab did (/api/go-data/outputs-collections).
 *
 * Two views, a setting of this page (?view=gallery): the list, cards grouped by
 * day, and the gallery, a grid of the images (only the generations that have
 * one) with the generation of the picked image beside it. The search box and
 * the model chips narrow what has loaded so far; the list keeps loading while
 * the end of it is in view, so a narrow search finds its matches.
 */
export default function PagedHistory() {
  const { name = "outputs", sub } = useParams();
  const collection = sub ? `${name}/${sub}` : name;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const gallery = params.get("view") === "gallery";
  const viewSuffix = gallery ? "?view=gallery" : "";
  const [selected, setSelected] = React.useState<string | null>(null);

  const [collections, setCollections] = React.useState<string[]>([]);
  React.useEffect(() => {
    const ctl = new AbortController();
    goGetJson<string[]>("/api/go-data/outputs-collections", ctl.signal)
      .then(setCollections)
      .catch(() => undefined); // the pills then show only the open collection
    return () => ctl.abort();
  }, []);
  // The open collection is always a choice, also when the list is not there (yet).
  const choices = collections.includes(collection) ? collections : [...collections, collection];

  const [newName, setNewName] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  // Makes collections/<newName> and opens it.
  const createCollection = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    setCreateError("");
    try {
      const r = await goSendJson<{ collections: string[] }>("POST", "/api/go-data/outputs-collections", { name });
      setCollections(r.collections);
      setNewName("");
      setCreateOpen(false);
      navigate(`/outputs/collections/${encodeURIComponent(name)}${viewSuffix}`);
    } catch (e) {
      setCreateError(errorText(e));
    } finally {
      setCreating(false);
    }
  };

  const [items, setItems] = React.useState<GenerationRaw[]>([]);
  const [total, setTotal] = React.useState<number | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");
  const [attempt, setAttempt] = React.useState(0);
  const sentinel = React.useRef<HTMLDivElement>(null);
  // The page being asked for, so a second ask for it while it is on the way is dropped.
  const asking = React.useRef<string | null>(null);
  // Aborted when the collection changes or the page closes, for every ask below.
  const ctlRef = React.useRef(new AbortController());

  const ask = React.useCallback(
    async (before: string | null, signal: AbortSignal) => {
      const key = before ?? "";
      if (asking.current === key) return;
      asking.current = key;
      setLoading(true);
      setError("");
      try {
        // A page can come back short (a folder without usable JSON is skipped)
        // while there is more: keep asking until something shows or it ends.
        let cursor = before;
        for (;;) {
          const q = `limit=${PAGE_SIZE}${cursor ? `&before=${encodeURIComponent(cursor)}` : ""}${gallery ? "&images=1" : ""}`;
          const path = collection.split("/").map(encodeURIComponent).join("/");
          const page = await goGetJson<Page>(`/api/go-data/outputs-page/${path}?${q}`, signal);
          if (signal.aborted) return;
          setTotal(page.total);
          setNext(page.next);
          if (page.items.length || !page.next) {
            setItems((old) => {
              const have = new Set(old.map((g) => g.filename));
              return [...old, ...page.items.filter((g) => !have.has(g.filename))];
            });
            return;
          }
          cursor = page.next;
        }
      } catch (e) {
        if (!signal.aborted) setError(errorText(e));
      } finally {
        if (!signal.aborted) {
          asking.current = null;
          setLoading(false);
        }
      }
    },
    [collection, gallery]
  );

  // A new collection (or Try again) starts from the top.
  React.useEffect(() => {
    const ctl = new AbortController();
    ctlRef.current = ctl;
    asking.current = null;
    setItems([]);
    setSelected(null);
    setTotal(null);
    setNext(null);
    ask(null, ctl.signal);
    return () => ctl.abort();
  }, [ask, attempt]);

  // The next page is asked for when the end of the list is in view. The
  // observer is made again after every page, so an end that is still in view
  // (a tall window, few cards) asks again.
  React.useEffect(() => {
    const el = sentinel.current;
    if (!el || !next || loading || error) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) ask(next, ctlRef.current.signal);
      },
      { rootMargin: "600px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [next, loading, error, ask]);

  const onDeleted = (filename: string) => {
    setItems((old) => old.filter((g) => g.filename !== filename));
    setTotal((n) => (n === null ? n : Math.max(0, n - 1)));
  };

  // Search and model filter, over what has loaded.
  const [query, setQuery] = React.useState("");
  const [model, setModel] = React.useState<string | null>(null);
  React.useEffect(() => {
    setQuery("");
    setModel(null);
  }, [collection]);
  const models = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of items) counts.set(modelOf(g), (counts.get(modelOf(g)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);
  const shown = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((g) => (!model || modelOf(g) === model) && (!q || searchTextOf(g).includes(q)));
  }, [items, query, model]);
  const filtering = query.trim() !== "" || model !== null;
  const groups = React.useMemo(() => groupByDay(shown), [shown]);
  const selectedItem = items.find((g) => g.filename === selected);

  const heading = collectionTitle(collection);
  const count =
    total === null
      ? loading
        ? "Loading…"
        : ""
      : next
      ? `${items.length} of ${total} loaded`
      : `${total} ${total === 1 ? "generation" : "generations"}`;

  return (
    <Template title={heading}>
      <div className="flex w-full max-w-7xl flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{heading}</h1>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {count}
            </p>
          </div>
          <div className="inline-flex rounded-lg border bg-muted p-0.5" role="group" aria-label="View">
            <ViewButton active={!gallery} onClick={() => setParams({}, { replace: true })} icon={<LayoutGrid className="h-4 w-4" />}>
              List
            </ViewButton>
            <ViewButton
              active={gallery}
              onClick={() => setParams({ view: "gallery" }, { replace: true })}
              icon={<ImageIcon className="h-4 w-4" />}
            >
              Gallery
            </ViewButton>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Collections">
          {choices.map((c) => (
            <button
              key={c}
              type="button"
              aria-current={c === collection ? "page" : undefined}
              onClick={() => navigate(`/outputs/${c}${viewSuffix}`)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition-colors",
                c === collection
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
            >
              {collectionTitle(c)}
            </button>
          ))}
          <Popover open={createOpen} onOpenChange={setCreateOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex items-center gap-1 rounded-full border border-dashed px-3 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
                New collection
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72">
              <form
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  createCollection();
                }}
              >
                <Input
                  aria-label="New collection name"
                  placeholder="Collection name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                />
                {createError && <p className="text-sm text-destructive">{createError}</p>}
                <Button type="submit" size="sm" disabled={creating || !newName.trim()}>
                  Create collection
                </Button>
              </form>
            </PopoverContent>
          </Popover>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search the loaded generations"
              placeholder="Search text, model, seed…"
              className="pl-8 pr-8"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear the search"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {models.length > 1 &&
            models.map(([m, n]) => (
              <button
                key={m}
                type="button"
                aria-pressed={model === m}
                onClick={() => setModel(model === m ? null : m)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs capitalize transition-colors",
                  model === m
                    ? "border-primary bg-primary/10 text-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                )}
              >
                {m.replace(/_/g, " ")} <span className="opacity-60">{n}</span>
              </button>
            ))}
        </div>

        {gallery ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] content-start gap-2.5">
              {shown.map((g) => {
                const title = titleOf(g);
                return (
                  g.image && (
                    <button
                      key={g.filename}
                      type="button"
                      title={title}
                      aria-pressed={selected === g.filename}
                      onClick={() => setSelected(g.filename)}
                      className={cn(
                        "group relative aspect-square overflow-hidden rounded-lg border bg-muted text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected === g.filename && "ring-2 ring-primary"
                      )}
                    >
                      {/* Only the images on screen are fetched. */}
                      <img
                        src={"/" + g.image}
                        alt={title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                      <span className="absolute inset-x-0 bottom-0 line-clamp-2 bg-gradient-to-t from-black/70 to-transparent p-2 pt-6 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                        {title}
                      </span>
                    </button>
                  )
                );
              })}
            </div>
            <div className="order-first self-start lg:sticky lg:top-4 lg:order-none">
              {selectedItem ? (
                <GenerationCard
                  key={selectedItem.filename}
                  generation={selectedItem}
                  collection={collection}
                  collections={choices}
                  onDeleted={onDeleted}
                  showImage={false}
                />
              ) : (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Pick an image to see its generation.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {groups.map((group) => (
              <section key={group.label} aria-label={group.label}>
                <h2 className="mb-2.5 text-sm font-medium text-muted-foreground">
                  {group.label} <span className="opacity-60">· {group.items.length}</span>
                </h2>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] items-start gap-4">
                  {group.items.map((generation) => (
                    <GenerationCard
                      key={generation.filename}
                      generation={generation}
                      collection={collection}
                      collections={choices}
                      onDeleted={onDeleted}
                      showDate={false}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}

        <div ref={sentinel} className="h-px" />
        {error && (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm text-destructive">{error}</p>
            <Button onClick={() => setAttempt(attempt + 1)}>Try again</Button>
          </div>
        )}
        {!error && loading && items.length > 0 && <p className="text-sm text-muted-foreground">Loading more…</p>}
        {!error && !loading && next && (
          <div>
            <Button variant="outline" onClick={() => ask(next, ctlRef.current.signal)}>
              Load more
            </Button>
          </div>
        )}
        {!error && !loading && total === 0 && (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            {collection === "outputs"
              ? "Nothing here yet. Generations you make show up here."
              : collection === "favorites"
              ? "No favorites yet. Press the star on a generation in History to keep it here."
              : "This collection is empty. Use “Save a copy to” on a generation to add it."}
          </p>
        )}
        {!error && !loading && !next && total !== 0 && items.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {gallery ? "No generation here has an image." : "No generation here has details to show."}
          </p>
        )}
        {!error && items.length > 0 && shown.length === 0 && filtering && (
          <p className="text-sm text-muted-foreground">
            {next ? "Nothing among the loaded generations matches yet." : "Nothing matches."}{" "}
            <button
              type="button"
              className="text-primary hover:underline"
              onClick={() => {
                setQuery("");
                setModel(null);
              }}
            >
              Clear the filter
            </button>
          </p>
        )}
      </div>
    </Template>
  );
}

const ViewButton = ({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={cn(
      "flex items-center gap-1.5 rounded-md px-3 py-1 text-sm transition-colors",
      active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
    )}
  >
    {icon}
    {children}
  </button>
);
