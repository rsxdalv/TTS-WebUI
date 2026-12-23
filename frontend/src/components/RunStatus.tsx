import React from "react";
import { elapsedText, progressText } from "../functions/gradioProgress";
import { useElapsed } from "../hooks/useElapsed";
import { useGradioProgress } from "../hooks/useGradioProgress";
import { cn } from "../lib/utils";
import { DownloadNotice } from "./DownloadNotice";
import { Progress } from "./ui/progress";

/**
 * What a page says while it generates: how long it has been, the engine's progress when it reports any, and a model download
 * when one is running. Renders nothing while idle, and stays hidden for the first second so a quick call does not flash.
 * `gradio` is for runs that go through /api/gradio; other engines have no progress to ask for.
 */
export function RunStatus({ busy, gradio = false, className }: { busy: boolean; gradio?: boolean; className?: string }) {
  const seconds = useElapsed(busy);
  const progress = useGradioProgress(busy && gradio);
  if (!busy) return null;
  const said = progressText(progress);
  return (
    // inline-size containment: a long sentence wraps in the column it is in, and does not widen it
    <div data-testid="run-status" className={cn("flex w-full flex-col gap-1 text-sm text-muted-foreground [contain:inline-size]", className, seconds < 1 && "hidden")}>
      <div className="tabular-nums">Running for {elapsedText(seconds)}</div>
      {said && (
        <div data-testid="run-progress" className="flex flex-col gap-1">
          {progress!.fraction !== null && <Progress value={progress!.fraction * 100} className="h-2" />}
          <span className="wrap-break-word">{said}</span>
        </div>
      )}
      <DownloadNotice busy={busy} />
    </div>
  );
}
