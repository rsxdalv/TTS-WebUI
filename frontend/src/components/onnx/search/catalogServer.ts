import React from "react";
import { DEFAULT_SERVER } from "./api";

/**
 * The catalog server the searcher asks: this app's own unless another address
 * was saved in Settings. Remembered in this browser, and shared, so the search
 * page follows a change made in the Settings window at once.
 */
const KEY = "tts-webui-onnx-catalog";
const EVENT = "tts-webui-onnx-catalog";

// What to answer when the browser keeps nothing (a private window).
let fallback = DEFAULT_SERVER;

export const readCatalogServer = (): string => {
  try {
    return window.localStorage.getItem(KEY) || DEFAULT_SERVER;
  } catch {
    return fallback;
  }
};

/** Saves the address; an empty one, or the app's own, goes back to the default. */
export const setCatalogServer = (server: string) => {
  const value = server.trim().replace(/\/+$/, "");
  fallback = value || DEFAULT_SERVER;
  try {
    if (fallback === DEFAULT_SERVER) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, fallback);
  } catch {
    // the choice only lasts for this page load
  }
  window.dispatchEvent(new Event(EVENT));
};

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** The catalog server the searcher asks, and how to change it. */
export const useCatalogServer = (): [string, (server: string) => void] => [
  React.useSyncExternalStore(subscribe, readCatalogServer, () => DEFAULT_SERVER),
  setCatalogServer,
];
