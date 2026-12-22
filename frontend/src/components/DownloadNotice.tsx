import { DownloadIcon } from "lucide-react";
import { useHfDownload } from "../hooks/useHfDownload";
import { downloadingText } from "../functions/hfDownload";
import { cn } from "../lib/utils";

/** Under a Generate button: says so while a model is being downloaded for the run in progress. Renders nothing otherwise. */
export function DownloadNotice({ busy, className }: { busy: boolean; className?: string }) {
  const text = downloadingText(useHfDownload(busy));
  if (!text) return null;
  return (
    <div role="status" data-testid="download-notice" className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
      <DownloadIcon className="h-4 w-4 shrink-0 animate-pulse" aria-hidden />
      {text}
    </div>
  );
}
