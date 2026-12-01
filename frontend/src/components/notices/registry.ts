import React from "react";

/**
 * The notices of the app shell: dialogs that open on their own, one at a time
 * (documentation/core-rewrite/NOTICES.md). A notice is registered once, at
 * module load, by the feature that owns it. The host (NoticeHost) decides
 * whether and when to show it.
 */
export type NoticeKind = "setup" | "changelog";

/** What a notice can do to itself. Each one closes the dialog. */
export type NoticeActions = {
  /** Never show it again (stored). */
  dismiss: () => void;
  /** Not now: hidden until the browser tab is closed (not stored). */
  later: () => void;
  /** The thing it asked for is finished (stored like dismiss, but a different word in config.json). */
  done: () => void;
};

export type Notice = {
  /** Stable key in config.json["notices"]: a-z, 0-9, ".", "_", "-" (at most 64). Include a version where it should come back ("changelog.1.4.0"). */
  id: string;
  kind: NoticeKind;
  /** Higher is shown first. Convention: setup 100, changelog 10. */
  priority: number;
  /** The dialog's title. */
  title: string;
  /** A line under the title. */
  description?: string;
  /**
   * Stored as dismissed the moment it is first shown, so it never comes back
   * whatever the person does. For what is shown once (a changelog). The close
   * button then means "dismiss"; without it, close means "later".
   */
  once?: boolean;
  /** Extra condition, asked each time the host picks (synchronous: keep it cheap). Not shown when it says false. */
  shouldShow?: () => boolean;
  /** The body. Use the actions for buttons; the dialog has no buttons of its own except the close X. */
  render: (actions: NoticeActions) => React.ReactNode;
};

const notices = new Map<string, Notice>();
const listeners = new Set<() => void>();
let snapshot: Notice[] = [];

const changed = () => {
  snapshot = [...notices.values()];
  listeners.forEach((l) => l());
};

/** Add a notice (an id registered twice is replaced). Returns what removes it again. */
export const registerNotice = (notice: Notice): (() => void) => {
  notices.set(notice.id, notice);
  changed();
  return () => {
    if (notices.get(notice.id) === notice) {
      notices.delete(notice.id);
      changed();
    }
  };
};

const holds = new Set<Promise<unknown>>();

/**
 * A module that registers its notice only after an answer (a fetch) hands that
 * work in here, so that a notice which depends on another one being registered
 * or not (the changelog yields to the setup splash) can wait for it with
 * `noticesSettled()`. Give the promise that ends after `registerNotice`.
 */
export const holdNotices = (work: Promise<unknown>): void => {
  holds.add(work);
  const release = () => void holds.delete(work);
  work.then(release, release);
};

/** Resolves when no module is still deciding whether to register (see holdNotices). Never rejects. */
export const noticesSettled = async (): Promise<void> => {
  while (holds.size) await Promise.allSettled([...holds]);
};

export const registeredNotices = (): Notice[] => snapshot;

export const subscribeNotices = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Registered notices, updated when one is added or removed. */
export const useRegisteredNotices = (): Notice[] =>
  React.useSyncExternalStore(subscribeNotices, registeredNotices, registeredNotices);

const REOPEN = "tts-webui:reopen-notice";
let reopenPending: string | null = null;

/**
 * Show a notice again now, whatever is stored (for a "Review the security
 * choices" button). Closing it by the X does nothing to its state; its own
 * buttons act as usual. Works before the host has mounted.
 */
export const reopenNotice = (id: string): void => {
  reopenPending = id;
  window.dispatchEvent(new CustomEvent<string>(REOPEN, { detail: id }));
};

/** For the host: the id asked for before it listened, taken once. */
export const takePendingReopen = (): string | null => {
  const id = reopenPending;
  reopenPending = null;
  return id;
};

export const onReopen = (handler: (id: string) => void): (() => void) => {
  const listener = (e: Event) => {
    reopenPending = null;
    handler((e as CustomEvent<string>).detail);
  };
  window.addEventListener(REOPEN, listener);
  return () => window.removeEventListener(REOPEN, listener);
};
