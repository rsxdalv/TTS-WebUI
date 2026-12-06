// Unit 11 (mixdown and export) owns this file.
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDaw } from "../context";
import { exportToHistory } from "../api";
import { DEFAULT_TAIL_SECONDS, MAX_TAIL_SECONDS, clampTail, useMixdown } from "./mixdown";

type Status = { kind: "ok" | "error"; text: string } | null;

/** A file name for the download: the project name without characters files cannot have. */
export function wavFileName(projectName: string): string {
  const base = projectName
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  return `${base || "mix"}.wav`;
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // After the click has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** "Download WAV" and "Save to History" (api.exportToHistory) with progress and a result message. */
export function ExportButton() {
  const { project } = useDaw();
  const { mixdown, isExporting } = useMixdown();
  const [tail, setTail] = useState(String(DEFAULT_TAIL_SECONDS));
  const [busy, setBusy] = useState<"download" | "history" | null>(null);
  const [status, setStatus] = useState<Status>(null);

  const working = busy !== null || isExporting;

  async function run(kind: "download" | "history") {
    setBusy(kind);
    setStatus(null);
    try {
      const tailSeconds = clampTail(tail.trim() === "" ? undefined : Number(tail));
      const mix = await mixdown({ tailSeconds });
      if (kind === "download") {
        download(mix.blob, wavFileName(project.name));
        const text = "Mix downloaded.";
        setStatus({ kind: "ok", text });
        toast.success(text);
      } else {
        const saved = await exportToHistory(mix.blob, {
          name: project.name,
          projectId: project.id,
          duration: mix.duration,
          sampleRate: mix.sampleRate,
        });
        const text = `Saved to History: ${saved.dir}`;
        setStatus({ kind: "ok", text });
        toast.success(text);
      }
    } catch (e) {
      const text = `Export failed: ${e instanceof Error ? e.message : String(e)}`;
      setStatus({ kind: "error", text });
      toast.error(text);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1 text-sm text-muted-foreground">
        Tail (s)
        <Input
          type="number"
          min={0}
          max={MAX_TAIL_SECONDS}
          step={0.5}
          value={tail}
          onChange={(e) => setTail(e.target.value)}
          disabled={working}
          className="h-8 w-16 px-2"
          aria-label="Tail in seconds after the last clip"
        />
      </label>
      <Button size="sm" variant="outline" disabled={working} onClick={() => run("download")}>
        {busy === "download" ? "Exporting…" : "Download WAV"}
      </Button>
      <Button size="sm" disabled={working} onClick={() => run("history")}>
        {busy === "history" ? "Exporting…" : "Save to History"}
      </Button>
      {status && (
        <span
          role="status"
          className={status.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
        >
          {status.text}
        </span>
      )}
    </div>
  );
}
