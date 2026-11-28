import React from "react";
import { DownloadIcon, Loader2Icon, WrenchIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AudioRef, ToolPart } from "./chat";

/** A clip the assistant generated: a player and a download link. */
export const AudioClip = ({ clip }: { clip: AudioRef }) => (
  <div className="flex flex-col gap-1 border-t px-3 py-2">
    {/* controls only: the file is a WAV from this server's own store */}
    <audio controls preload="metadata" src={clip.url} className="h-10 w-full" />
    <div className="flex items-center justify-between text-xs text-muted-foreground">
      <span>
        {clip.seconds > 0 ? `${clip.seconds.toFixed(1)} s · ` : ""}
        {Math.max(1, Math.round(clip.bytes / 1024))} KiB WAV
      </span>
      <a href={clip.url} download={clip.id} className="inline-flex items-center gap-1 underline underline-offset-2">
        <DownloadIcon className="h-3 w-3" /> Download
      </a>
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
export const ToolCard = ({ part }: { part: ToolPart }) => {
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
            <pre className="max-h-48 overflow-auto rounded bg-muted p-2 text-xs">{pretty(part.input)}</pre>
          </div>
          {(part.output || part.errorText) && (
            <div>
              <div className="mb-1 text-xs font-medium text-muted-foreground">What the model read</div>
              <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">
                {part.output?.text ?? part.errorText}
              </pre>
            </div>
          )}
        </div>
      </details>
      {part.output?.audio?.map((clip) => <AudioClip key={clip.id} clip={clip} />)}
    </div>
  );
};
