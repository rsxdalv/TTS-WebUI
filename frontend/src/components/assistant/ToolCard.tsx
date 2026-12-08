import React from "react";
import { Link } from "react-router-dom";
import { CheckIcon, DownloadIcon, HistoryIcon, Loader2Icon, WrenchIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { errorText, goSendJson } from "../../functions/goData";
import { AudioPlayer } from "../MemoizedWaveSurferPlayer";
import type { AudioRef, ToolPart } from "./chat";

/** What the History entry records: the words and the model and voice that made the clip. */
type ClipSource = { text: string; model: string; voice: string; speed: number };

const sourceOf = (input: unknown): ClipSource => {
  const i = (input ?? {}) as Record<string, unknown>;
  return {
    text: typeof i.text === "string" ? i.text : "",
    model: typeof i.model === "string" ? i.model : "",
    voice: typeof i.voice === "string" ? i.voice : "",
    speed: typeof i.speed === "number" ? i.speed : 0,
  };
};

/** The clip's "Save to history" control: a button, then a link to where it went. */
const SaveToHistory = ({
  clip,
  source,
  onSaved,
}: {
  clip: AudioRef;
  source: ClipSource;
  onSaved?: (clipId: string, folder: string) => void;
}) => {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  if (clip.history) {
    return (
      <Link to="/outputs/outputs" className="inline-flex items-center gap-1 underline underline-offset-2" title={clip.history}>
        <CheckIcon className="h-3 w-3" /> Saved to history
      </Link>
    );
  }
  return (
    <span className="inline-flex items-center gap-2">
      {error && (
        <span role="alert" className="text-destructive" title={error}>
          Could not save
        </span>
      )}
      <button
        type="button"
        disabled={busy || !source.text}
        title={source.text ? "Save this clip to the Outputs history" : "The text of this clip is not known"}
        className="inline-flex items-center gap-1 underline underline-offset-2 disabled:opacity-50"
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const r = await goSendJson<{ folder: string }>(
              "POST",
              `/api/go-data/assistant/audio/${encodeURIComponent(clip.id)}/save`,
              source,
            );
            onSaved?.(clip.id, r.folder);
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2Icon className="h-3 w-3 animate-spin" /> : <HistoryIcon className="h-3 w-3" />}
        Save to history
      </button>
    </span>
  );
};

/** A clip the assistant generated: a player, a download link and the History button. */
export const AudioClip = ({
  clip,
  source,
  onSaved,
}: {
  clip: AudioRef;
  source: ClipSource;
  onSaved?: (clipId: string, folder: string) => void;
}) => (
  <div className="flex flex-col gap-1 border-t px-3 py-2">
    {/* the footer below has the download link, under the clip's own name */}
    <AudioPlayer url={clip.url} showDownload={false} />
    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
      <span>
        {clip.seconds > 0 ? `${clip.seconds.toFixed(1)} s · ` : ""}
        {Math.max(1, Math.round(clip.bytes / 1024))} KiB WAV
      </span>
      <span className="flex items-center gap-4">
        <SaveToHistory clip={clip} source={source} onSaved={onSaved} />
        <a href={clip.url} download={clip.id} className="inline-flex items-center gap-1 underline underline-offset-2">
          <DownloadIcon className="h-3 w-3" /> Download
        </a>
      </span>
    </div>
  </div>
);

const pretty = (value: unknown) => {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};

/** A line that says what the call is about, so a collapsed card is still readable. */
const preview = (part: ToolPart): string => {
  const input = part.input as Record<string, unknown> | null;
  if (part.toolName === "generate_speech" && typeof input?.text === "string") {
    const t = input.text.replace(/\s+/g, " ").trim();
    return t.length > 70 ? t.slice(0, 70) + "…" : t;
  }
  return "";
};

/**
 * One tool call: name, state, and (opened) its input and what the model read.
 * Clips are always visible, outside the folded part.
 */
export const ToolCard = ({
  part,
  onClipSaved,
}: {
  part: ToolPart;
  onClipSaved?: (clipId: string, folder: string) => void;
}) => {
  const running = part.state === "input-available";
  const failed = part.state === "output-error" || !!part.output?.isError;
  const note = preview(part);
  return (
    <div className="my-2 overflow-hidden rounded-md border bg-card text-sm text-card-foreground">
      <details>
        <summary className="flex cursor-pointer select-none items-center gap-2 px-3 py-2">
          <WrenchIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="font-mono text-xs">{part.toolName}</span>
          {running ? (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Loader2Icon className="h-3 w-3 animate-spin" /> running
            </span>
          ) : (
            <span className={cn("text-xs", failed ? "text-destructive" : "text-green-600 dark:text-green-500")}>
              {failed ? "failed" : "done"}
            </span>
          )}
          {note && <span className="min-w-0 truncate text-xs text-muted-foreground">“{note}”</span>}
        </summary>
        <div className="space-y-2 border-t px-3 py-2">
          <div>
            <div className="mb-1 text-xs font-medium text-muted-foreground">Input</div>
            <pre className="max-h-48 overflow-auto rounded-sm bg-muted p-2 text-xs">{pretty(part.input)}</pre>
          </div>
          {(part.output || part.errorText) && (
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">What the model read</div>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-sm bg-muted p-2 text-xs">
                {part.output?.text ?? part.errorText}
              </pre>
            </div>
          )}
        </div>
      </details>
      {part.output?.audio?.map((clip) => (
        <AudioClip key={clip.id} clip={clip} source={sourceOf(part.input)} onSaved={onClipSaved} />
      ))}
    </div>
  );
};
