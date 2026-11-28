import React from "react";
import { ArrowUpIcon, FolderIcon, HardDriveIcon, HomeIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { errorText, goGetJson } from "../../functions/goData";

type Entry = { name: string; path: string };
type Listing = {
  path: string;
  parent: string;
  roots: Entry[];
  home: string;
  dirs: Entry[];
  truncated: boolean;
  /** The path asked for was not there: `path` is the closest folder above it that is. */
  fallback: boolean;
  requested?: string;
};

/**
 * Pick a folder on the computer the app runs on. A browser cannot say where a
 * folder is on disk, so the folders come from the server
 * (GET /api/go-data/folders, answered only to this computer). The path can also
 * be typed in the bar above the list.
 */
export const FolderPicker = ({
  open,
  onOpenChange,
  title,
  initialPath,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Where to start: the field's value, or its default location ("~" is the home folder). The closest existing folder is opened. */
  initialPath: string;
  onPick: (path: string) => void;
}) => {
  const [listing, setListing] = React.useState<Listing | null>(null);
  const [typed, setTyped] = React.useState("");
  const [hidden, setHidden] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [note, setNote] = React.useState("");
  const latest = React.useRef(0);

  const load = async (
    path: string,
    opts: { hidden?: boolean; fallback?: boolean; nearest?: boolean; note?: string } = {},
  ) => {
    const mine = ++latest.current;
    setBusy(true);
    setError("");
    try {
      const q = new URLSearchParams();
      if (path) q.set("path", path);
      if (opts.hidden ?? hidden) q.set("hidden", "1");
      if (opts.nearest) q.set("nearest", "1");
      const answer = await goGetJson<Listing>(`/api/go-data/folders?${q}`);
      if (mine !== latest.current) return;
      setListing(answer);
      setTyped(answer.path);
      setNote(
        answer.fallback
          ? `${answer.requested} is not there (yet), so this shows the closest folder that is.`
          : (opts.note ?? ""),
      );
    } catch (e) {
      if (mine !== latest.current) return;
      if (opts.fallback && path) {
        // The field names a folder that is not there (yet): start from home instead.
        void load("", { hidden: opts.hidden, note: `${path} cannot be used, so this starts at your home folder.` });
        return;
      }
      setError(errorText(e));
    } finally {
      if (mine === latest.current) setBusy(false);
    }
  };

  React.useEffect(() => {
    if (!open) return;
    setNote("");
    setHidden(false);
    void load(initialPath.trim(), { hidden: false, fallback: true, nearest: true });
    // Only when the picker opens: later loads are the user's own steps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const go = (path: string) => void load(path);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-w-xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl">
        <div className="shrink-0 border-b px-5 py-3.5">
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
        </div>
        <div className="flex flex-col gap-3 p-5">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              go(typed);
            }}
          >
            <Button
              type="button"
              variant="outline"
              size="icon"
              title="Up one folder"
              aria-label="Up one folder"
              disabled={!listing?.parent || busy}
              onClick={() => listing?.parent && go(listing.parent)}
            >
              <ArrowUpIcon className="h-4 w-4" />
            </Button>
            <Input
              aria-label="Folder path"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
            <Button type="submit" variant="outline" disabled={busy || !typed.trim()}>
              Go
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {listing?.home && (
              <Button type="button" variant="outline" size="sm" onClick={() => go(listing.home)}>
                <HomeIcon className="mr-1.5 h-3.5 w-3.5" />
                Home
              </Button>
            )}
            {listing?.roots.map((r) => (
              <Button key={r.path} type="button" variant="outline" size="sm" onClick={() => go(r.path)}>
                <HardDriveIcon className="mr-1.5 h-3.5 w-3.5" />
                {r.name}
              </Button>
            ))}
          </div>

          {/* A fixed height, so loading a folder does not move what is below. */}
          <div
            className="h-64 overflow-y-auto rounded-md border"
            aria-busy={busy}
            aria-label="Folders"
          >
            {listing && listing.dirs.length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">No folders inside this one.</p>
            )}
            {listing?.dirs.map((d) => (
              <button
                key={d.path}
                type="button"
                onClick={() => go(d.path)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <FolderIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{d.name}</span>
              </button>
            ))}
            {listing?.truncated && (
              <p className="p-3 text-xs text-muted-foreground">Only the first folders are shown. Type the path to go deeper.</p>
            )}
          </div>

          <p className={error ? "min-h-5 text-sm text-red-600" : "min-h-5 text-sm text-muted-foreground"}>
            {error || note}
          </p>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => {
                  setHidden(e.target.checked);
                  void load(listing?.path ?? "", { hidden: e.target.checked });
                }}
              />
              Show hidden folders
            </label>
            <div className="ml-auto flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!listing || busy}
                onClick={() => {
                  if (!listing) return;
                  onPick(listing.path);
                  onOpenChange(false);
                }}
              >
                Use this folder
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
