import { useCallback, useEffect, useState } from "react";
import { FolderOpen, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../../components/ui/dialog";
import { deleteProject, getProject, listProjects, saveProject } from "../api";
import { writeLastProjectId } from "../autosave";
import { useDaw } from "../context";
import type { DawContextValue } from "../context";
import type { ProjectDoc, ProjectSummary } from "../types";

// ---- Pure helpers (also used by ProjectBar; tested in ProjectDialog.test.ts) ----

/** "2:05" for 125 seconds; "0:00" for anything that is not a finite number >= 0. */
export function formatDuration(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

/** Local date and time of an ISO string, "" when it does not parse. */
export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString();
}

/** "3 tracks"; "1 track". */
export function formatTracks(n: number): string {
  return `${n} ${n === 1 ? "track" : "tracks"}`;
}

/** Newest first; a stable copy, entries with an unreadable time go last. */
export function sortProjects(list: ProjectSummary[]): ProjectSummary[] {
  const t = (p: ProjectSummary) => {
    const v = Date.parse(p.updatedAt);
    return Number.isNaN(v) ? -Infinity : v;
  };
  return [...list].sort((a, b) => {
    const d = t(b) - t(a);
    return d === 0 || Number.isNaN(d) ? 0 : d > 0 ? 1 : -1;
  });
}

/** A document with no clip has nothing a person could lose. */
export function hasContent(doc: ProjectDoc): boolean {
  return doc.tracks.some((t) => t.clips.length > 0);
}

export function errorText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "unknown error";
}

type SaveDeps = { save?: typeof saveProject };
type SaveCtx = Pick<DawContextValue, "getDocument" | "setSaveState">;

/**
 * Save the open project now and publish the state through setSaveState (the
 * same fields useAutosave publishes). Throws after recording saveError.
 */
export async function saveCurrent(daw: SaveCtx, deps: SaveDeps = {}): Promise<void> {
  const save = deps.save ?? saveProject;
  daw.setSaveState({ saving: true });
  try {
    const res = await save(daw.getDocument());
    daw.setSaveState({ dirty: false, saving: false, savedAt: res.updatedAt, saveError: null });
  } catch (e) {
    daw.setSaveState({ saving: false, saveError: errorText(e) });
    throw e;
  }
}

/**
 * Called before a project is replaced (New, Open): saves unsaved work first.
 * Returns true when it is safe to switch; false when the save failed (the
 * caller keeps the current project and tells the person).
 */
export async function leaveProject(
  daw: Pick<DawContextValue, "project" | "getDocument" | "setSaveState">,
  deps: SaveDeps = {}
): Promise<boolean> {
  if (!daw.project.dirty) return true;
  if (!hasContent(daw.getDocument())) return true;
  try {
    await saveCurrent(daw, deps);
    return true;
  } catch {
    return false;
  }
}

// ---- The dialog ----

export interface ProjectDialogProps {
  /** Controlled mode (ProjectBar). Leave both out and the dialog brings its own "Open..." button. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** List of projects (api.listProjects) to open or delete. */
export function ProjectDialog({ open, onOpenChange }: ProjectDialogProps = {}) {
  const [inner, setInner] = useState(false);
  const controlled = open !== undefined;
  const isOpen = controlled ? open : inner;
  const setOpen = useCallback(
    (v: boolean) => {
      if (!controlled) setInner(v);
      onOpenChange?.(v);
    },
    [controlled, onOpenChange]
  );

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            <FolderOpen className="mr-2 h-4 w-4" />
            Open...
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Projects</DialogTitle>
          <DialogDescription>Open a saved project or delete one you no longer need.</DialogDescription>
        </DialogHeader>
        {isOpen && <ProjectList onClose={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ProjectList({ onClose }: { onClose: () => void }) {
  const daw = useDaw();
  const [items, setItems] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setError(null);
    listProjects().then(
      (list) => {
        if (!cancelled) setItems(sortProjects(list));
      },
      (e) => {
        if (!cancelled) setError(errorText(e));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const open = async (p: ProjectSummary) => {
    if (p.id === daw.project.id) {
      onClose();
      return;
    }
    setBusy(p.id);
    try {
      if (!(await leaveProject(daw))) {
        toast.error("The open project could not be saved, so it was left as it is.");
        return;
      }
      const doc = await getProject(p.id);
      daw.loadDocument(doc);
      writeLastProjectId(doc.id);
      onClose();
    } catch (e) {
      toast.error(`Could not open "${p.name}": ${errorText(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (p: ProjectSummary) => {
    setBusy(p.id);
    try {
      await deleteProject(p.id);
      setItems((cur) => (cur ? cur.filter((x) => x.id !== p.id) : cur));
      setConfirming(null);
      toast.success(`Deleted "${p.name}"`);
      // The open project is gone from the disk: continue in an empty one so
      // the next autosave does not bring it back.
      if (p.id === daw.project.id) daw.newProject();
    } catch (e) {
      toast.error(`Could not delete "${p.name}": ${errorText(e)}`);
    } finally {
      setBusy(null);
    }
  };

  if (error) {
    return (
      <div className="flex flex-col items-start gap-3 text-sm" role="alert">
        <p className="text-destructive">Could not list the projects: {error}</p>
        <Button variant="outline" size="sm" onClick={() => setReload((n) => n + 1)}>
          Try again
        </Button>
      </div>
    );
  }
  if (items === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading projects...
      </p>
    );
  }
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No saved projects yet. A project is saved as you work on it.</p>;
  }

  return (
    <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto" aria-label="Saved projects">
      {items.map((p) => {
        const current = p.id === daw.project.id;
        const working = busy === p.id;
        return (
          <li key={p.id} className="flex items-center gap-3 rounded-md border p-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{p.name || "Untitled"}</span>
                {current && <span className="rounded bg-muted px-1.5 py-0.5 text-xs">open</span>}
              </div>
              <div className="text-xs text-muted-foreground">
                {formatTracks(p.tracks)} · {formatDuration(p.duration)}
                {formatWhen(p.updatedAt) && ` · ${formatWhen(p.updatedAt)}`}
              </div>
            </div>
            {confirming === p.id ? (
              <div className="flex items-center gap-2">
                <span className="text-xs">Delete for good?</span>
                <Button variant="destructive" size="sm" disabled={working} onClick={() => remove(p)}>
                  Delete
                </Button>
                <Button variant="ghost" size="sm" disabled={working} onClick={() => setConfirming(null)}>
                  Keep
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <Button size="sm" disabled={working} onClick={() => open(p)}>
                  {working ? <Loader2 className="h-4 w-4 animate-spin" /> : current ? "Close" : "Open"}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  disabled={working}
                  aria-label={`Delete ${p.name || "Untitled"}`}
                  onClick={() => setConfirming(p.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
