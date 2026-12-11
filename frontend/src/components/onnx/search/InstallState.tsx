import React from "react";
import { CheckIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import type { OnnxEngine } from "../../../functions/onnxEngines";
import { ProgressBar } from "./ProgressBar";
import { button, errorColor, muted, okColor } from "./styles";
import type { Entry, RowContext } from "./types";
import { diskWarning, useDisk } from "./useDisk";

/** What the engines listing says of an installed catalog model's file (onnx/handler.go). */
type Installed = OnnxEngine & { url?: string; sha256?: string };

/**
 * The catalog lists another file under the address this model was installed from: the release asset was replaced.
 * Only models installed from the searcher say which file they came from; pinned ones move with the app.
 */
export const updateAvailable = (entry: Entry, installed: Installed | undefined): boolean =>
  !!installed?.user &&
  !!installed.sha256 &&
  !!entry.sha256 &&
  installed.url === entry.url &&
  installed.sha256.toLowerCase() !== entry.sha256.toLowerCase();

const note = "inline-flex items-center gap-1 self-center whitespace-nowrap text-xs";
const icon = "size-3.5 shrink-0";

/**
 * How a model stands on this machine (installed, update available, downloading, little disk space left).
 * `children` is what the row offers when there is nothing to say: its Install button, or Open and Remove.
 * While the model downloads, the bar takes their place.
 */
export const InstallState = ({ entry: e, ctx, children }: { entry: Entry; ctx: RowContext; children?: React.ReactNode }) => {
  const disk = useDisk();
  const installed: Installed | undefined = e.package ? ctx.installed[e.package] : undefined;

  if (ctx.install?.state === "running" && ctx.install.name === e.name) {
    const { progress } = ctx.install;
    return (
      <span role="status" className="inline-flex w-32 flex-col justify-center gap-1 self-center text-xs tabular-nums">
        <span className={muted}>{progress === undefined ? "Installing…" : `Downloading ${Math.round(progress * 100)}%`}</span>
        {progress !== undefined && <ProgressBar value={progress} label={`Downloading ${e.title ?? e.name}`} />}
      </span>
    );
  }

  if (installed) {
    const refused = ctx.privileges !== null && !ctx.privileges.allowed;
    return (
      <>
        <span className={`${note} ${okColor}`}>
          <CheckIcon className={icon} aria-hidden />
          Installed
        </span>
        {updateAvailable(e, installed) && (
          <button
            type="button"
            className={`${button} inline-flex items-center gap-1`}
            disabled={ctx.installing || refused}
            title={refused ? "Installing is done on the control port" : "The model's file has changed since you installed it: download it again"}
            onClick={() => ctx.onInstall(e)}
          >
            <RefreshCwIcon className={icon} aria-hidden />
            Update available
          </button>
        )}
        {children}
      </>
    );
  }

  const warning = e.runnable && !e.pinned ? diskWarning(e.size, disk) : null;
  return (
    <>
      {warning && (
        <span role="img" aria-label={warning.text} title={warning.text} className={`${note} ${warning.level === "full" ? errorColor : "text-amber-700 dark:text-amber-400"}`}>
          <TriangleAlertIcon className={icon} aria-hidden />
        </span>
      )}
      {children}
    </>
  );
};
