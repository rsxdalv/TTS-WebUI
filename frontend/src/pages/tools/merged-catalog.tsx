import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ExtensionJsonPanel } from "../../components/ExtensionJsonPanel";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { installText } from "../../catalog/install";
import { useCatalog } from "../../catalog/load";
import { allExtensions } from "../../catalog/model";
import { usePrivileges } from "../../functions/privileges";
import { Template } from "../../components/Template";
import { Button, Card, buttonClass, Chip, Notice, Page, SearchInput, Section, kit } from "../../components/kit";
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
import { InstallLog } from "../../components/onnx/search/InstallLog";
import { useInstalls } from "../../components/onnx/search/useInstalls";
import { MIN_SEARCH, audioCppSearchItems, searchAudioCpp, searchModels, searcherItems } from "./mergedCatalog/searcher";
import type { Entry as SearchEntry } from "../../components/onnx/search/types";
import { CatalogSource } from "./mergedCatalog/CatalogSource";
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
const STEP = 12;

const NOTHING: Filters = { query: "", category: "", runtime: "", onlyNew: false, installed: false };

/** The id of the "Add from JSON" section: /extensions/catalog#add-from-json opens the page there. */
export const ADD_FROM_JSON_ID = "add-from-json";

const ELSEWHERE = [
  { to: "/extensions/onnx-search", title: "ONNX searcher", text: "Thousands of speech and audio models from sherpa-onnx and Hugging Face." },
  { to: "/extensions/audiocpp-search", title: "audio.cpp searcher", text: "GGUF models for the audio.cpp runtime." },
];

const Grid = ({
  items,
  store,
  showCategory,
  onAddJson,
  onInstallModel,
  installRefused,
}: {
  items: CatalogItem[];
  store: ExtensionsStore;
  showCategory?: boolean;
  onAddJson: (item: CatalogItem) => void;
  onInstallModel: (e: SearchEntry) => void;
  installRefused: boolean;
}) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {items.map((i) =>
      isAboutOnly(i) ? (
        <AboutOnlyCard key={i.key} item={i} showCategory={showCategory} />
      ) : (
        <ItemCard key={i.key} item={i} store={store} showCategory={showCategory} onAddJson={onAddJson} onInstallModel={onInstallModel} installRefused={installRefused} />
      ),
    )}
  </div>
);

/** The front page is a few of each kind; choosing a chip or searching lists every match, a step at a time. */
function Catalog({ onAddJson, catalogEntries }: { onAddJson: (item: CatalogItem) => void; catalogEntries: ReturnType<typeof allExtensions> | null }) {
  const store = useExtensions();
  const addOns = useAddOnModules();
  const pages = useInstalledExtPages();
  const [params, setParams] = useSearchParams();
  // "Installed" is in the address (?installed=1), so the old Installed and Only Installed addresses can preselect it.
  const [state, setFilters] = useState<Filters>({ ...NOTHING, query: params.get("search") ?? "" });
  const filters: Filters = { ...state, installed: params.get("installed") === "1" };
  const [shown, setShown] = useState(STEP);
  // categories folded to their title on the front page (kept while the page is open)
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const fold = (id: string) => setFolded((f) => { const n = new Set(f); if (!n.delete(id)) n.add(id); return n; });

  const privileges = usePrivileges();
  const refused = privileges !== null && !privileges.allowed;
  const installs = useInstalls((m) => window.alert(m));
  // a typed search also asks the ONNX searcher (cached for ten minutes: searcher.ts); what it finds is listed with the rest
  const [fromSearcher, setFromSearcher] = useState<{ error: string; items: SearchEntry[]; audio: CatalogItem[] }>({ error: "", items: [], audio: [] });
  const [asking, setAsking] = useState(false);
  const typed = filters.query;
  useEffect(() => {
    let alive = true;
    if ([...typed.trim()].length < MIN_SEARCH) {
      setFromSearcher({ error: "", items: [], audio: [] });
      return;
    }
    setAsking(true);
    const t = setTimeout(() => {
      void Promise.all([searchModels(typed), searchAudioCpp(typed)]).then(([r, a]) => {
        if (!alive) return;
        setFromSearcher({ items: r.items, error: r.error || a.error, audio: audioCppSearchItems(a.items) });
        setAsking(false);
      });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [typed]);
  const installModel = async (e: SearchEntry) => {
    await installs.installModel(e);
    void store.reload();
  };
  const items = useMemo(() => {
    const base = withAbout(buildItems(store.entries, store.audioCpp, addOns.items, pages.items, catalogEntries), store.audioCpp);
    return discoveryOrder([...base, ...searcherItems(fromSearcher.items, base), ...fromSearcher.audio]);
  }, [store.entries, store.audioCpp, addOns.items, pages.items, catalogEntries, fromSearcher.items, fromSearcher.audio]);
  const found = filterItems(items, filters);
  const categories = countBy(items, filters, "category");
  const runtimes = countBy(items, filters, "runtime");
  const total = (counts: Map<unknown, number>) => [...counts.values()].reduce((a, b) => a + b, 0);

  const set = (patch: Partial<Filters>) => {
    const { installed, ...rest } = patch;
    // "Installed" and "Hide what I have" are opposites: turning one on turns the other off
    if (installed !== undefined) {
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (installed) next.set("installed", "1");
          else next.delete("installed");
          return next;
        },
        { replace: true },
      );
      if (installed) rest.onlyNew = false;
    }
    if (rest.onlyNew) setParams((p) => { const next = new URLSearchParams(p); next.delete("installed"); return next; }, { replace: true });
    setFilters((f) => ({ ...f, ...rest }));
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
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-48 flex-1">
            <SearchInput value={filters.query} onChange={(query) => set({ query })} label="Search the catalog" />
          </div>
          <label className={cn("flex items-center gap-2 text-sm", kit.ink)}>
            <input type="checkbox" checked={filters.installed} onChange={(e) => set({ installed: e.target.checked })} />
            Installed
          </label>
        </div>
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
            <input type="checkbox" checked={filters.onlyNew} onChange={(e) => set({ onlyNew: e.target.checked, ...(e.target.checked ? { installed: false } : {}) })} />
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
          const isFolded = folded.has(c.id);
          return (
            <Section
              key={c.id}
              data-testid={`catalog-${c.id}`}
              title={c.label}
              count={list.length}
              onHeaderClick={() => fold(c.id)}
              actions={
                <>
                  {!isFolded && list.length > cards.length && <Button onClick={() => set({ category: c.id })}>Show all {list.length}</Button>}
                  <Button aria-expanded={!isFolded} aria-label={`${isFolded ? "Expand" : "Collapse"} ${c.label}`} onClick={() => fold(c.id)}>
                    {isFolded ? "Expand" : "Collapse"}
                  </Button>
                </>
              }
            >
              {!isFolded && <Grid items={cards} store={store} onAddJson={onAddJson} onInstallModel={installModel} installRefused={refused} />}
            </Section>
          );
        })
      ) : (
        <Section
          data-testid="catalog-results"
          title={filters.category ? categoryLabel(filters.category) : filters.runtime || "Matches"}
          count={found.length}
          actions={<Button onClick={() => set({ ...NOTHING, onlyNew: filters.onlyNew, installed: filters.installed })}>Back to overview</Button>}
        >
          <Grid items={found.slice(0, shown)} store={store} showCategory={!filters.category} onAddJson={onAddJson} onInstallModel={installModel} installRefused={refused} />
          {found.length > shown && (
            <Button className="self-center" size="md" onClick={() => setShown((n) => n + STEP)}>
              Show {Math.min(STEP, found.length - shown)} more of {found.length - shown}
            </Button>
          )}
        </Section>
      )}
      {(asking || fromSearcher.error) && (
        <p className={cn("text-xs", kit.muted)} data-testid="searcher-status">
          {asking ? "Asking the searchers…" : `A searcher could not be asked: ${fromSearcher.error}`}
        </p>
      )}
      <OperationDialog store={store} />
      <InstallLog install={installs.install} onCancel={installs.cancelInstall} onClose={installs.closeInstall} />
    </>
  );
}

/**
 * /extensions/catalog: the one catalog. Everything that can be added to the app or is on this computer (extensions,
 * models, decorators, add-ons, extension pages, the extension catalog's entries and the ONNX searcher's finds), with
 * Installed as a filter next to the search and the manage actions on what you have. Add from JSON is a popover. The
 * add-on and extension-page managers are on /add-ons. The old Installed, Only Installed and Extension Catalog
 * addresses come here (routes.tsx).
 */
const CatalogPage = () => {
  const { hash } = useLocation();
  const privileges = usePrivileges();
  const { state, reload } = useCatalog();
  const catalog = state.status === "ready" ? state.catalog : null;
  const catalogEntries = useMemo(() => (catalog ? allExtensions(catalog, false) : null), [catalog]);
  const [text, setText] = useState("");
  const [signal, setSignal] = useState(0);
  const [jsonOpen, setJsonOpen] = useState(hash === `#${ADD_FROM_JSON_ID}`);

  const addJson = (item: CatalogItem) => {
    if (!item.info) return;
    setText(installText(item.info));
    setSignal((n) => n + 1);
    setJsonOpen(true);
  };
  useEffect(() => {
    if (hash === `#${ADD_FROM_JSON_ID}`) setJsonOpen(true);
  }, [hash]);
  useEffect(() => {
    if (!jsonOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setJsonOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [jsonOpen]);

  return (
    <Template title="Catalog">
      <Page
        title="Catalog"
        description="Everything you can add to the app, whatever runs it, and what you have. Pick what you want to do, then install or open it."
        wide
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <ListingNav current="/extensions/catalog" />
          <Link className={buttonClass("secondary")} to="/add-ons">
            Add-ons
          </Link>
          <span className="relative">
            <button type="button" className={buttonClass("secondary")} aria-expanded={jsonOpen} aria-controls={ADD_FROM_JSON_ID} onClick={() => setJsonOpen((o) => !o)}>
              Add from JSON
            </button>
            {jsonOpen && (
              <div
                id={ADD_FROM_JSON_ID}
                role="dialog"
                aria-label="Add from JSON"
                data-testid="add-from-json"
                className={cn("absolute left-0 top-full z-40 mt-2 flex w-[min(42rem,90vw)] flex-col gap-2 rounded-lg p-3 shadow-lg", kit.edge, kit.surface)}
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className={cn("text-base font-bold", kit.ink)}>Add from JSON</h2>
                  <Button size="sm" onClick={() => setJsonOpen(false)}>
                    Close
                  </Button>
                </div>
                <p className={kit.prose}>
                  Paste one extension JSON object, or an array of them (your own). They are checked and previewed first; then they can be added to{" "}
                  <code className={kit.code}>extensions.external.json</code> and installed right away.
                </p>
                <ExtensionJsonPanel text={text} setText={setText} previewSignal={signal} />
              </div>
            )}
          </span>
          {ELSEWHERE.map((e) => (
            <Link key={e.to} to={e.to} className={buttonClass("secondary")} title={e.text}>
              {e.title} →
            </Link>
          ))}
        </div>
        <PrivilegeNotice privileges={privileges} what="Installing extensions" />
        <Catalog onAddJson={addJson} catalogEntries={catalogEntries} />
        {state.status === "error" && <Notice tone="warning">The extension catalog could not be read: {state.error}</Notice>}
        <CatalogSource catalog={catalog} reload={reload} />
      </Page>
    </Template>
  );
};

export default CatalogPage;
