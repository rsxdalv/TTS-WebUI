import { useCallback, useEffect, useState } from "react";

/** What is drawn. */
export type Theme = "light" | "dark";
/** What the user chose: a theme, or to follow the operating system. */
export type ThemePreference = Theme | "system";

const KEY = "tts-webui-theme";
const CHANGE = "tts-webui-theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const systemTheme = (): Theme => {
  try {
    return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
  } catch {
    return "light";
  }
};

/** Nothing stored is light, as it always was; "system" is only ever an explicit choice. */
export const readPreference = (): ThemePreference => {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "light" || v === "system" ? v : "light";
  } catch {
    return "light";
  }
};

export const resolveTheme = (preference: ThemePreference): Theme =>
  preference === "system" ? systemTheme() : preference;

export const readTheme = (): Theme => resolveTheme(readPreference());

/** Puts the theme on <html>: Tailwind's `dark:` classes and the .dark variables in globals.css follow it. */
export const applyTheme = (theme: Theme) => {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
};

export const useTheme = () => {
  const [preference, setPreference] = useState<ThemePreference>(readPreference);
  // Bumped when the operating system changes its mind while "system" is chosen.
  const [, setSystemTick] = useState(0);
  const theme = resolveTheme(preference);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // The operating system's setting, only while it is the one that counts.
  useEffect(() => {
    if (preference !== "system") return;
    const query = window.matchMedia(DARK_QUERY);
    const onChange = () => setSystemTick((n) => n + 1);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [preference]);

  // Another tab changed it, or another component using this hook (the toggle in
  // the header, the frame that passes the theme on to Gradio).
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === KEY && setPreference(readPreference());
    const onChange = (e: Event) => setPreference((e as CustomEvent<ThemePreference>).detail);
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGE, onChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CHANGE, onChange);
    };
  }, []);

  const set = useCallback((next: ThemePreference) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Private mode: the choice lasts until the page closes.
    }
    setPreference(next);
    window.dispatchEvent(new CustomEvent<ThemePreference>(CHANGE, { detail: next }));
  }, []);

  return {
    /** What is drawn now (also what the Gradio frames are told). */
    theme,
    /** What was chosen: light, dark or system. */
    preference,
    setTheme: set,
    /** The header's one-click switch: an explicit choice of the opposite of what is drawn. */
    toggle: () => set(theme === "dark" ? "light" : "dark"),
  };
};
