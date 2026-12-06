import { useEffect, useState } from "react";
import { FilePlus, FolderOpen, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { useDaw } from "../context";
import type { ProjectMeta } from "../types";
import { ProjectDialog, errorText, formatWhen, leaveProject, saveCurrent } from "./ProjectDialog";

/** The line next to the buttons: what state the project is in on disk. */
export function saveStatusText(p: Pick<ProjectMeta, "dirty" | "saving" | "savedAt" | "saveError">): string {
  if (p.saving) return "Saving...";
  if (p.saveError) return `Save failed: ${p.saveError}`;
  if (p.dirty) return "Unsaved changes";
  if (p.savedAt) {
    const when = new Date(p.savedAt);
    return Number.isNaN(when.getTime()) ? "Saved" : `Saved ${when.toLocaleTimeString()}`;
  }
  return "Not saved yet";
}

/** Project name field, New, Open, Save, save status. */
export function ProjectBar() {
  const daw = useDaw();
  const { project } = daw;
  const [draft, setDraft] = useState(project.name);
  const [listOpen, setListOpen] = useState(false);
  const [switching, setSwitching] = useState(false);

  // A different project (Open, New) brings its own name.
  useEffect(() => setDraft(project.name), [project.id, project.name]);

  const commitName = () => {
    const name = draft.trim();
    if (!name) {
      setDraft(project.name);
      return;
    }
    if (name !== project.name) daw.setName(name);
  };

  const newProject = async () => {
    setSwitching(true);
    try {
      if (!(await leaveProject(daw))) {
        toast.error("The open project could not be saved, so it was left as it is.");
        return;
      }
      daw.newProject();
    } finally {
      setSwitching(false);
    }
  };

  const saveNow = async () => {
    try {
      await saveCurrent(daw);
      toast.success("Project saved");
    } catch (e) {
      toast.error(`Could not save: ${errorText(e)}`);
    }
  };

  const status = saveStatusText(project);
  const failed = !!project.saveError && !project.saving;

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Project">
      <Input
        className="h-9 w-56"
        aria-label="Project name"
        value={draft}
        placeholder="Untitled project"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") setDraft(project.name);
        }}
      />
      <Button variant="outline" size="sm" disabled={switching} onClick={newProject}>
        <FilePlus className="mr-2 h-4 w-4" />
        New
      </Button>
      <Button variant="outline" size="sm" onClick={() => setListOpen(true)}>
        <FolderOpen className="mr-2 h-4 w-4" />
        Open...
      </Button>
      <Button variant="outline" size="sm" disabled={project.saving || switching} onClick={saveNow}>
        {project.saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Save
      </Button>
      <span
        className={`text-xs ${failed ? "text-destructive" : "text-muted-foreground"}`}
        role="status"
        aria-live="polite"
        title={project.savedAt ? `Last saved ${formatWhen(project.savedAt)}` : undefined}
      >
        {status}
      </span>
      <ProjectDialog open={listOpen} onOpenChange={setListOpen} />
    </div>
  );
}
