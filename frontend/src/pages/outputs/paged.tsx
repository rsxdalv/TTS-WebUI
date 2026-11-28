import React from "react";
import { useNavigate, useParams } from "react-router-dom";

import { HistoryCard } from "../../components/CardBig";
import { Button } from "../../components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import { Template } from "../../components/Template";
import { errorText, goGetJson } from "../../functions/goData";
import { GenerationRaw } from "../../types/Generation";

type Page = { items: GenerationRaw[]; total: number; next: string | null };

const PAGE_SIZE = 50;

/**
 * The History list that stays fast with a long history. /outputs/<name> asks
 * for every generation at once and draws all of them; this page asks Go for
 * PAGE_SIZE at a time (/api/go-data/outputs-page/<name>, which lists folders by
 * the timestamp in their name and opens only the ones it sends) and asks for
 * the next page when the end of the list scrolls into view. The cards are the
 * same ones. Both pages stay in the menu until this one is the one to keep.
 *
 * The collection is in the address: /outputs/paged/outputs, .../favorites or
 * .../collections/<name>. The selector lists the same collections as the
 * Gradio History tab (/api/go-data/outputs-collections).
 */
export default function PagedHistory() {
  const { name = "outputs", sub } = useParams();
  const collection = sub ? `${name}/${sub}` : name;
  const isFavorites = collection === "favorites";
  const navigate = useNavigate();

  const [collections, setCollections] = React.useState<string[]>([]);
  React.useEffect(() => {
    const ctl = new AbortController();
    goGetJson<string[]>("/api/go-data/outputs-collections", ctl.signal)
      .then(setCollections)
      .catch(() => undefined); // the selector then offers only the open collection
    return () => ctl.abort();
  }, []);
  // The open collection is always a choice, also when the list is not there (yet).
  const choices = collections.includes(collection) ? collections : [...collections, collection];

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
          const q = `limit=${PAGE_SIZE}${cursor ? `&before=${encodeURIComponent(cursor)}` : ""}`;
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
    [collection]
  );

  // A new collection (or Try again) starts from the top.
  React.useEffect(() => {
    const ctl = new AbortController();
    ctlRef.current = ctl;
    asking.current = null;
    setItems([]);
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

  return (
    <Template title={isFavorites ? "Favorites" : "History"}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-72">
            <Select
              value={collection}
              onValueChange={(c) => navigate(`/outputs/paged/${c}`)}
            >
              <SelectTrigger aria-label="Collection">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {choices.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="text-sm text-gray-500">
            {total === null
              ? loading
                ? "Loading…"
                : ""
              : `${items.length} shown of ${total} folders in ${collection}`}
          </div>
        </div>
        <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
          {items.map((generation) => (
            <HistoryCard
              key={generation.filename}
              metadata={generation}
              isFavorite={isFavorites}
            />
          ))}
        </div>
        <div ref={sentinel} className="h-px" />
        {error && (
          <div className="flex flex-col gap-2">
            <div className="text-red-600">{error}</div>
            <div>
              <Button onClick={() => setAttempt(attempt + 1)}>Try again</Button>
            </div>
          </div>
        )}
        {!error && loading && items.length > 0 && <div className="text-gray-500">Loading more…</div>}
        {!error && !loading && next && (
          <div>
            <Button onClick={() => ask(next, ctlRef.current.signal)}>Load more</Button>
          </div>
        )}
        {!error && !loading && total === 0 && <div className="text-gray-500">Nothing here yet.</div>}
      </div>
    </Template>
  );
}
