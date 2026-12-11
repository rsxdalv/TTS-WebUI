import React from "react";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { ProgressBar } from "./ProgressBar";
import { button, codeBlock, errorColor, okColor, panel } from "./styles";
import type { Install } from "./types";

const STATE: Record<Install["state"], { text: string; color: string }> = {
  running: { text: "running…", color: "" },
  done: { text: "installed", color: okColor },
  failed: { text: "failed", color: errorColor },
};

/**
 * The running (or just finished) install: its state and the lines it reports, in a popover fixed to the corner of
 * the window, so it is in view from whichever row Install was clicked on. It folds to its title line; a new install,
 * or one that fails, opens it again.
 */
export const InstallLog = ({ install, onCancel, onClose }: { install: Install | null; onCancel: () => void; onClose: () => void }) => {
  const [collapsed, setCollapsed] = React.useState(false);
  const log = React.useRef<HTMLPreElement>(null);
  const name = install?.name;
  const state = install?.state;
  const lineCount = install?.lines.length;

  React.useEffect(() => {
    if (state !== "done") setCollapsed(false);
  }, [name, state]);
  // the newest line stays in view
  React.useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lineCount, collapsed]);

  if (!install) return null;
  const title = `Install ${install.name.replace(/\.tar\.bz2$/, "")}`;
  const Chevron = collapsed ? ChevronUpIcon : ChevronDownIcon;
  const toggleLabel = collapsed ? "Show the install log" : "Hide the install log";
  return (
    <div
      role="dialog"
      aria-label="Install log"
      data-install-log
      className={`${panel} pointer-events-auto fixed bottom-4 right-4 z-[60] w-[28rem] max-w-[calc(100vw-2rem)] shadow-lg`}
    >
      <div className="flex gap-2 items-center text-sm">
        <b className="min-w-0 flex-1 truncate" title={title}>
          {title}
        </b>
        <span role="status" className={STATE[install.state].color}>
          {STATE[install.state].text}
        </span>
        <button type="button" className={button} aria-expanded={!collapsed} aria-label={toggleLabel} title={toggleLabel} onClick={() => setCollapsed(!collapsed)}>
          <Chevron className="h-4 w-4" />
        </button>
        {install.state === "running" ? (
          <button type="button" className={button} onClick={onCancel}>
            Cancel
          </button>
        ) : (
          <button type="button" className={button} onClick={onClose}>
            Close
          </button>
        )}
      </div>
      {install.state === "running" && install.progress !== undefined && (
        <ProgressBar value={install.progress} label={`Downloading for ${install.name}`} />
      )}
      {!collapsed && (
        <pre ref={log} className={`${codeBlock} max-h-48 whitespace-pre-wrap break-words`}>
          {install.lines.join("\n")}
        </pre>
      )}
    </div>
  );
};
