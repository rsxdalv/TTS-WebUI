import React from "react";

/**
 * Which menu layout the header uses. A comparison aid while the menu is being
 * redesigned (see MenuStyleOverlay): the choice is remembered in this browser
 * only. Once one layout wins, delete the others and this store.
 */
export const MENU_STYLES = [
  { id: "rows", label: "Rows", hint: "stacked rows, wrapping (current)" },
  { id: "dropdown", label: "Dropdowns", hint: "one row, submenus open below" },
  { id: "strip", label: "Scrolling strip", hint: "each row on one line, arrows to scroll" },
  { id: "overflow", label: "Overflow “More”", hint: "what does not fit goes into More" },
  { id: "sidebar", label: "Sidebar", hint: "tree on the left" },
] as const;

export type MenuStyle = (typeof MENU_STYLES)[number]["id"];

const KEY = "tts-webui-menu-style";
const EVENT = "tts-webui-menu-style";
const DEFAULT: MenuStyle = "rows";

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
