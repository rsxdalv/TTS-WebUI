import React from "react";

const AREA = "[data-paste-area]";

/**
 * Give pasted files to the file input inside `area`, as if they had been picked there, so its own
 * checks apply. With several drop areas on a page, the one under the pointer wins, then the focused one.
 */
export const pasteIntoArea = (area: Element, e: ClipboardEvent, doc: Document = document) => {
  const files = e.clipboardData?.files;
  if (!files?.length || e.defaultPrevented) return;
  const target = doc.querySelector(`${AREA}:hover`) ?? doc.activeElement?.closest(AREA);
  if (target !== area) return;
  const input = area.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input || input.disabled) return;
  e.preventDefault();
  input.files = files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};

/** Paste support for a drop area: `ref` goes on the element that has `data-paste-area`. */
export const usePasteFiles = (ref: React.RefObject<Element | null>) => {
  React.useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (ref.current) pasteIntoArea(ref.current, e);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [ref]);
};
