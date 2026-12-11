import React from "react";
import type { Detail } from "./detail";
import { button, codeBlock, panel } from "./styles";

/** The pin snippet or the file list of one entry, over the page: it is seen from whichever row asked for it. */
export const DetailPanel = ({ detail, onClose }: { detail: Detail | null; onClose: () => void }) => {
  React.useEffect(() => {
    if (!detail) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [detail, onClose]);
  if (!detail) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={detail.name}
        className={`${panel} w-full max-w-3xl shadow-xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex gap-2 items-center">
          <b className="mr-auto break-all">{detail.name}</b>
          <button className={button} onClick={() => navigator.clipboard?.writeText(detail.text)}>
            Copy
          </button>
          <button className={button} onClick={onClose}>
            Close
          </button>
        </div>
        <pre className={`${codeBlock} max-h-[70vh]`}>{detail.text}</pre>
      </div>
    </div>
  );
};
