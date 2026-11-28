import React from "react";

/**
 * Small browser-side state of the sidebar: folded to its thin rail (remembered
 * in this browser), and, on windows narrower than md where the sidebar is not
 * beside the page, open as a drawer (not remembered).
 */
const COLLAPSED_KEY = "tts-webui-sidebar-collapsed";
const COLLAPSED_EVENT = "tts-webui-sidebar-collapsed";
const DRAWER_EVENT = "tts-webui-sidebar-drawer";

const readCollapsed = () => {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
};

const subscribeTo =
  (...events: string[]) =>
  (cb: () => void) => {
    events.forEach((e) => window.addEventListener(e, cb));
    return () => events.forEach((e) => window.removeEventListener(e, cb));
  };

const subscribeCollapsed = subscribeTo(COLLAPSED_EVENT, "storage");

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

let drawerOpen = false;
const setDrawer = (open: boolean) => {
  if (drawerOpen === open) return;
  drawerOpen = open;
  window.dispatchEvent(new Event(DRAWER_EVENT));
};
export const openSidebarDrawer = () => setDrawer(true);
export const closeSidebarDrawer = () => setDrawer(false);

const subscribeDrawer = subscribeTo(DRAWER_EVENT);
export const useSidebarDrawerOpen = (): boolean =>
  React.useSyncExternalStore(subscribeDrawer, () => drawerOpen, () => false);

const DESKTOP = "(min-width: 768px)";
const subscribeDesktop = (cb: () => void) => {
  const m = window.matchMedia(DESKTOP);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
/** md and wider: the sidebar stands beside the page. */
export const useIsDesktop = (): boolean =>
  React.useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP).matches,
    () => true,
  );
