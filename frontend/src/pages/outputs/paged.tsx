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
import { Input } from "../../components/ui/input";
import { Template } from "../../components/Template";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { GenerationRaw } from "../../types/Generation";

type Page = { items: GenerationRaw[]; total: number; next: string | null };

const PAGE_SIZE = 50;

/**
 * A card with what the Gradio History tab has, through Go: delete (asked first,
 * in a popover on the button), favorite (a save into "favorites"), save to
 * voices, open folder, and save a copy into another collection. A copy never
 * replaces anything, so saving the same generation twice says so. One line
 * under the card says what happened.
 */
const PagedCard = ({
  generation,
  collection,
  collections,
  onDeleted,
}: {
  generation: GenerationRaw;
  collection: string;
  collections: string[];
  onDeleted: (filename: string) => void;
}) => {
  const folder = generation.folder_root;
  const [message, setMessage] = React.useState("");
  const [failed, setFailed] = React.useState(false);
  const targets = collections.filter((c) => c !== collection);

  const run = async (busy: string, work: () => Promise<unknown>, done: string) => {
    setMessage(busy);
    setFailed(false);
    try {
      await work();
      setMessage(done);
      return true;
    } catch (e) {
      setFailed(true);
      setMessage(errorText(e));
      return false;
    }
  };
  const save = (to: string) =>
    run("Saving…", () => goSendJson("POST", "/api/go-data/outputs-save", { directory: folder, to }), `Saved to ${to}`);
  // The card asks first (confirmDelete below); by now the answer is yes.
  const remove = async () => {
    if (!folder) return;
    const ok = await run("Deleting…", () => goSendJson("POST", "/api/go-data/outputs-delete", { directory: folder }), "Deleted");
    if (ok) onDeleted(generation.filename);
  };
  // Opens the folder in the file manager of the computer the app runs on (only
  // answered to a page opened on that computer).
  const openFolder = () =>
    run("Opening…", () => goSendJson("POST", "/api/go-data/outputs-open", { directory: folder }), "Opened the folder");
  // A Bark generation's .npz goes into voices/.
  const saveToVoices = () =>
    run(
      "Saving…",
      () => goSendJson("POST", "/api/go-data/outputs-save-voice", { npz: generation.api_filename?.replace(".ogg", ".npz") }),
      "Saved to voices"
    );

  return (
    <div className="flex flex-col items-start">
      <HistoryCard
        metadata={generation}
        isFavorite={collection === "favorites"}
        confirmDelete="Delete this generation from the disk? This cannot be undone."
        onDelete={remove}
        onAddFavorite={() => save("favorites")}
        onOpenFolder={openFolder}
        onSaveToVoices={saveToVoices}
      />
      {folder && (
        <div className="flex w-full max-w-md items-center gap-2 px-1 pb-1 text-sm">
          {targets.length > 0 && (
            // The value stays empty, so the same collection can be picked again after an error.
            <Select value="" onValueChange={save}>
              <SelectTrigger aria-label="Save to collection" className="h-8 w-56">
                <SelectValue placeholder="Save to collection…" />
              </SelectTrigger>
              <SelectContent>
                {targets.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {message && <span className={failed ? "text-red-600" : "text-gray-500"}>{message}</span>}
        </div>
      )}
    </div>
  );
};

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

  const [newName, setNewName] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState("");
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
      navigate(`/outputs/paged/collections/${encodeURIComponent(name)}`);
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
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              createCollection();
            }}
          >
            <Input
              aria-label="New collection name"
              placeholder="New collection name"
              className="w-56"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <Button type="submit" variant="secondary" disabled={creating || !newName.trim()}>
              Create collection
            </Button>
          </form>
          <div className="text-sm text-gray-500">
            {total === null
              ? loading
                ? "Loading…"
                : ""
              : `${items.length} shown of ${total} folders in ${collection}`}
          </div>
        </div>
        {createError && <div className="text-red-600">{createError}</div>}
        <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
          {items.map((generation) => (
            <PagedCard
              key={generation.filename}
              generation={generation}
              collection={collection}
              collections={choices}
              onDeleted={(filename) => {
                setItems((old) => old.filter((g) => g.filename !== filename));
                setTotal((n) => (n === null ? n : Math.max(0, n - 1)));
              }}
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
