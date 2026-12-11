import React from "react";
import { rowKey, type Entry } from "./types";

const ring: React.CSSProperties = { outline: "2px solid #0ea5e9", outlineOffset: -2 };

const focusVisible = (el: Element) => {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
};

/**
 * Moving between rows with the arrow keys (Home and End too); Enter opens one. Returns the extra attributes of
 * each row. The table is one Tab stop: the row last focused, else the first. Keys count only while a row itself
 * has the focus, so inputs, selects, dialogs and the buttons inside a row keep theirs. Enter clicks the row, so
 * it opens exactly what a click opens (a stack's row hands over all its builds).
 */
export const useKeyboardNav = ({ items }: { items: Entry[]; onOpen: (e: Entry) => void }) => {
  const [active, setActive] = React.useState<string | null>(null);
  const [ringed, setRinged] = React.useState<string | null>(null);
  const byKey = React.useRef(false);

  const rowProps = React.useCallback(
    (e: Entry): React.HTMLAttributes<HTMLTableRowElement> => {
      const key = rowKey(e);
      // a stack's row may show any of its builds
      const keys = (item: Entry) => [item, ...(item.variants ?? [])].map(rowKey);
      const onPage = active !== null && items.some((item) => keys(item).includes(active));
      const tabbable = onPage ? key === active : !!items[0] && keys(items[0]).includes(key);
      return {
        tabIndex: tabbable ? 0 : -1,
        style: ringed === key ? ring : undefined,
        onFocus: (event) => {
          if (event.target !== event.currentTarget) return;
          setActive(key);
          setRinged(byKey.current || focusVisible(event.currentTarget) ? key : null);
        },
        onBlur: (event) => {
          if (event.target === event.currentTarget) setRinged(null);
        },
        onKeyDown: (event) => {
          const row = event.currentTarget;
          if (event.target !== row || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (event.key === "Enter") {
            event.preventDefault();
            if (!event.repeat) row.click();
            return;
          }
          const rows = Array.from(row.parentElement?.children ?? []).filter((r): r is HTMLElement =>
            r.hasAttribute("data-row-key"),
          );
          const at = rows.indexOf(row);
          const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: rows.length - 1 }[event.key];
          if (to === undefined) return;
          event.preventDefault();
          byKey.current = true;
          rows[to]?.focus();
          byKey.current = false;
        },
      };
    },
    [items, active, ringed],
  );

  return { rowProps };
};
