import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Template } from "../../components/Template";
import { Button, Card, Chip, Notice, Page, SearchInput, Section, kit } from "../../components/kit";
import { ListingNav } from "../launcher/ListingNav";
import { cn } from "../../lib/utils";
import {
  OperationDialog,
  ReadOnlyNotice,
  categoryLabel,
  useAddOnModules,
  useExtensions,
  useInstalledExtPages,
  type ExtensionsStore,
} from "../launcher/extensions";
import { AboutOnlyCard, ItemCard } from "./mergedCatalog/ItemCard";
import {
  BROWSE_CATEGORIES,
  RUNTIMES,
  buildItems,
  countBy,
  discoveryOrder,
  filterItems,
  frontCards,
  isAboutOnly,
  withAbout,
  type CatalogItem,
  type Filters,
} from "./mergedCatalog/items";

/** Cards of a category on the front page, and cards per step of a filtered list. */
const PREVIEW = 6;
const STEP = 24;

const NOTHING: Filters = { query: "", category: "", runtime: "", onlyNew: false };

const ELSEWHERE = [
  { to: "/onnx-search", title: "ONNX searcher", text: "Thousands of speech and audio models from sherpa-onnx and Hugging Face." },
  { to: "/audiocpp-search", title: "audio.cpp searcher", text: "GGUF models for the audio.cpp runtime." },
  { to: "/tools/extension-catalog", title: "Online catalog", text: "Extensions published since this install, and adding your own." },
];

const Grid = ({ items, store, showCategory }: { items: CatalogItem[]; store: ExtensionsStore; showCategory?: boolean }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {items.map((i) =>
      isAboutOnly(i) ? (
        <AboutOnlyCard key={i.key} item={i} showCategory={showCategory} />
      ) : (
        <ItemCard key={i.key} item={i} store={store} showCategory={showCategory} />
      ),
    )}
  </div>
);

/** The front page is a few of each kind; choosing a chip or searching lists every match, a step at a time. */
function Catalog() {
  const store = useExtensions();
  const addOns = useAddOnModules();
  const pages = useInstalledExtPages();
  const [filters, setFilters] = useState<Filters>(NOTHING);
  const [shown, setShown] = useState(STEP);

  const items = useMemo(
    () => discoveryOrder(withAbout(buildItems(store.entries, store.audioCpp, addOns.items, pages.items), store.audioCpp)),
    [store.entries, store.audioCpp, addOns.items, pages.items],
  );
  const found = filterItems(items, filters);
  const categories = countBy(items, filters, "category");
  const runtimes = countBy(items, filters, "runtime");
  const total = (counts: Map<unknown, number>) => [...counts.values()].reduce((a, b) => a + b, 0);

  const set = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setShown(STEP);
  };
  const front = !filters.query.trim() && !filters.category && !filters.runtime;

  if (store.error) return <Notice tone="danger">{store.error}</Notice>;
  if (!store.data) return <p className={cn("text-sm", kit.muted)}>Reading the catalog…</p>;

  return (
    <>
      <ReadOnlyNotice store={store} />
      {store.data.requires_error && <Notice tone="danger">{store.data.requires_error}</Notice>}
      {(addOns.error || pages.error) && (
        <Notice tone="warning">Add-ons or extension pages are missing from this list: {addOns.error || pages.error}</Notice>
      )}

      <Card className="flex flex-col gap-3">
        <SearchInput value={filters.query} onChange={(query) => set({ query })} label="Search the catalog" />
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="What it does">
          <span className={cn("w-24 shrink-0 text-xs font-semibold uppercase tracking-wide", kit.muted)}>Does</span>
          <Chip active={!filters.category} count={total(categories)} onClick={() => set({ category: "" })}>
            Anything
          </Chip>
          {BROWSE_CATEGORIES.filter((c) => categories.get(c.id) || filters.category === c.id).map((c) => (
            <Chip
              key={c.id}
              active={filters.category === c.id}
              count={categories.get(c.id) ?? 0}
              onClick={() => set({ category: filters.category === c.id ? "" : c.id })}
            >
              {c.label}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="What runs it">
          <span className={cn("w-24 shrink-0 text-xs font-semibold uppercase tracking-wide", kit.muted)}>Runs on</span>
          <Chip active={!filters.runtime} count={total(runtimes)} onClick={() => set({ runtime: "" })}>
            Anything
          </Chip>
          {RUNTIMES.filter((r) => runtimes.get(r) || filters.runtime === r).map((r) => (
            <Chip key={r} active={filters.runtime === r} count={runtimes.get(r) ?? 0} onClick={() => set({ runtime: filters.runtime === r ? "" : r })}>
              {r}
            </Chip>
          ))}
          <label className={cn("ml-auto flex items-center gap-2 text-sm", kit.ink)}>
            <input type="checkbox" checked={filters.onlyNew} onChange={(e) => set({ onlyNew: e.target.checked })} />
            Hide what I have
          </label>
        </div>
      </Card>

      {found.length === 0 ? (
        <Notice tone="info" data-testid="catalog-empty">
          Nothing matches.{" "}
          <button type="button" className={kit.link} onClick={() => set(NOTHING)}>
            Clear the filters
          </button>{" "}
          or look in one of the places below.
        </Notice>
      ) : front ? (
        BROWSE_CATEGORIES.map((c) => {
          const list = found.filter((i) => i.category === c.id);
          if (!list.length) return null;
          const cards = frontCards(list, PREVIEW);
          return (
            <Section
              key={c.id}
              data-testid={`catalog-${c.id}`}
              title={c.label}
              count={list.length}
              actions={
                list.length > cards.length ? (
                  <Button onClick={() => set({ category: c.id })}>Show all {list.length}</Button>
                ) : undefined
              }
            >
              <Grid items={cards} store={store} />
            </Section>
          );
        })
      ) : (
        <Section
          data-testid="catalog-results"
          title={filters.category ? categoryLabel(filters.category) : filters.runtime || "Matches"}
          count={found.length}
          actions={<Button onClick={() => set({ ...NOTHING, onlyNew: filters.onlyNew })}>Back to overview</Button>}
        >
          <Grid items={found.slice(0, shown)} store={store} showCategory={!filters.category} />
          {found.length > shown && (
            <Button className="self-center" size="md" onClick={() => setShown((n) => n + STEP)}>
              Show {Math.min(STEP, found.length - shown)} more of {found.length - shown}
            </Button>
          )}
        </Section>
      )}
      <OperationDialog store={store} />
    </>
  );
}

/** /tools/merged-catalog: everything that can be added to the app, in one place, for finding something new. */
const MergedCatalogPage = () => (
  <Template title="Merged Catalog">
    <Page
      title="Merged Catalog"
      description="Everything you can add to the app, whatever runs it. Pick what you want to do, then install it."
      wide
    >
      <ListingNav current="/tools/merged-catalog" />
      <Catalog />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {ELSEWHERE.map((e) => (
          <Link key={e.to} to={e.to} className={cn("rounded-lg p-3 shadow-sm hover:border-sky-600 dark:hover:border-sky-500", kit.edge, kit.surface, kit.focus)}>
            <span className={cn("block font-semibold", kit.ink)}>{e.title} →</span>
            <span className={cn("block text-xs", kit.muted)}>{e.text}</span>
          </Link>
        ))}
      </div>
    </Page>
  </Template>
);

export default MergedCatalogPage;
