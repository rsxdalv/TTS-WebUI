import React from "react";

/**
 * Which menu layout the header uses. A comparison aid while the menu is being
 * redesigned (Settings > Menu layout): the choice is remembered in this browser
 * only. Once one layout wins, delete the others and this store.
 */
export const MENU_STYLES = [
  { id: "rows", label: "Rows", hint: "stacked rows, wrapping (the old menu)" },
  { id: "dropdown", label: "Dropdowns", hint: "one row, submenus open below" },
  { id: "strip", label: "Scrolling strip", hint: "each row on one line, arrows to scroll" },
  { id: "overflow", label: "Overflow “More”", hint: "what does not fit goes into More" },
  { id: "sidebar", label: "Sidebar", hint: "tree on the left, search as a palette (Ctrl/Cmd+K)" },
] as const;

export type MenuStyle = (typeof MENU_STYLES)[number]["id"];

const KEY = "tts-webui-menu-style";
const EVENT = "tts-webui-menu-style";
/** What a browser that has not chosen gets. */
export const DEFAULT_MENU_STYLE: MenuStyle = "sidebar";
const DEFAULT = DEFAULT_MENU_STYLE;

const read = (): MenuStyle => {
  try {
    const v = window.localStorage.getItem(KEY);
    return MENU_STYLES.some((s) => s.id === v) ? (v as MenuStyle) : DEFAULT;
  } catch {
    return DEFAULT;
  }
};

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

export const setMenuStyle = (style: MenuStyle) => {
  try {
    window.localStorage.setItem(KEY, style);
  } catch {
    // private window: the choice only lasts for this page load
  }
  window.dispatchEvent(new Event(EVENT));
};

export const useMenuStyle = (): MenuStyle =>
  React.useSyncExternalStore(subscribe, read, () => DEFAULT);

/** Whether the sidebar is folded to its thin rail; remembered in this browser. */
const COLLAPSED_KEY = "tts-webui-sidebar-collapsed";
const COLLAPSED_EVENT = "tts-webui-sidebar-collapsed";

const readCollapsed = () => {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};

const subscribeCollapsed = (cb: () => void) => {
  window.addEventListener(COLLAPSED_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(COLLAPSED_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

export const setSidebarCollapsed = (collapsed: boolean) => {
  try {
    window.localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    // private window: the choice only lasts for this page load
  }
  window.dispatchEvent(new Event(COLLAPSED_EVENT));
};

export const useSidebarCollapsed = (): boolean =>
  React.useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
