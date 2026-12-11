import { button, panel } from "./styles";
import type { Install } from "./types";

/** The running (or just finished) install: its state and the lines it reports. */
export const InstallLog = ({ install, onCancel, onClose }: { install: Install | null; onCancel: () => void; onClose: () => void }) => {
  if (!install) return null;
  return (
    <div className={panel}>
      <div className="flex gap-2 items-center">
        <b className="break-all">
          Install {install.name.replace(/\.tar\.bz2$/, "")}:{" "}
          {install.state === "running" ? "running" : install.state === "done" ? "installed" : "failed"}
        </b>
        {install.state === "running" ? (
          <button className={button} onClick={onCancel}>
            Cancel
          </button>
        ) : (
          <button className={button} onClick={onClose}>
            Close
          </button>
        )}
      </div>
      <pre className="text-xs overflow-auto max-h-48">{install.lines.join("\n")}</pre>
    </div>
  );
};
