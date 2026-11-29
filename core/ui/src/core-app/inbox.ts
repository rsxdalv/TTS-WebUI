// inbox: the small list behind the bell in the header. Pages and components post
// what the user may want to know (a notice from the launcher, "restart to apply",
// a problem with the Gradio host) instead of drawing a banner in the page's fold.
// It lives in memory; what is persistent (the migration notice) is posted again by
// whoever owns it on each load.
import { useSyncExternalStore } from "react";
import type { ReactNode } from "react";

export interface InboxItem {
  // key names the item: posting the same key again replaces it.
  key: string;
  // rev changes when the item has something new to say; the bell counts an item as
  // unread until this key@rev has been seen.
  rev: string;
  tone: "info" | "warn";
  title: string;
  body: ReactNode;
  // dismissable adds a clear button (the item is removed, not just marked read).
  dismissable?: boolean;
  // bare: the body is a card of its own, so the bell draws no frame or title around it.
  bare?: boolean;
}

let items: InboxItem[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function setItem(item: InboxItem) {
  const at = items.findIndex((i) => i.key === item.key);
  items = at < 0 ? [...items, item] : items.map((i, n) => (n === at ? item : i));
  emit();
}

export function removeItem(key: string) {
  if (!items.some((i) => i.key === key)) return;
  items = items.filter((i) => i.key !== key);
  emit();
}

export function useInbox(): InboxItem[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
  );
}
