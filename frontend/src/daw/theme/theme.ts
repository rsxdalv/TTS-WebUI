// Unit 22 (theme) owns this file.
//
// The editor's colours come from the app's Tailwind tokens (CSS variables in app/globals.css, written as
// "h s% l%" without hsl()), in the light and the dark mode. The app switches mode with a `dark` class on
// <html> (lib/theme.ts). The library needs concrete colour strings (its waveforms are drawn on canvases and
// styled-components), so the variables are resolved with getComputedStyle and turned into rgb()/rgba().
// The waveforms use the library's "inverted" draw mode: `waveOutlineColor` is the clip's background and
// `waveFillColor` the bars.
import { useEffect, useState } from "react";
import { darkTheme, defaultTheme } from "@waveform-playlist/ui-components";
import type { WaveformTheme } from "@waveform-playlist/ui-components";

/** The tokens read from the page. All but `radius` are required for the app theme; otherwise the library's own theme is used. */
export const TOKEN_NAMES = [
  "background",
  "foreground",
  "card",
  "muted",
  "muted-foreground",
  "primary",
  "primary-foreground",
  "border",
  "input",
  "accent",
  "ring",
  "chart-1",
  "chart-2",
] as const;
export type TokenName = (typeof TOKEN_NAMES)[number];
/** Raw token values, as the CSS variables hold them ("220 13% 91%"). */
export type RawTokens = Partial<Record<TokenName, string>>;
export type ThemeMode = "light" | "dark";

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface BuildOptions {
  /** The value of --radius ("0.5rem"). */
  radius?: string;
  /** The page's font family; empty keeps the library's. */
  fontFamily?: string;
}

/** "220.9 39.3% 11%" (also "220, 39%, 11%", "220deg 39% 11%" or "hsl(...)") to red, green and blue in 0..255. Null when it is not a colour. */
export function parseHsl(raw: string | undefined | null): Rgb | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim();
  const wrapped = /^hsla?\((.*)\)$/i.exec(s);
  if (wrapped) s = wrapped[1].trim();
  const m = /^(-?\d*\.?\d+)(?:deg)?[\s,]+(\d*\.?\d+)%[\s,]+(\d*\.?\d+)%$/.exec(s);
  if (!m) return null;
  const h = (((Number(m[1]) % 360) + 360) % 360) / 360;
  const sat = Math.min(100, Number(m[2])) / 100;
  const l = Math.min(100, Number(m[3])) / 100;
  if (![h, sat, l].every(Number.isFinite)) return null;
  const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
  const p = 2 * l - q;
  const channel = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const to255 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  if (sat === 0) {
    const g = to255(l);
    return { r: g, g, b: g };
  }
  return { r: to255(channel(h + 1 / 3)), g: to255(channel(h)), b: to255(channel(h - 1 / 3)) };
}

/** `a` with `t` (0..1) of `b` mixed in. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.min(1, Math.max(0, t));
  const f = (x: number, y: number) => Math.round(x + (y - x) * k);
  return { r: f(a.r, b.r), g: f(a.g, b.g), b: f(a.b, b.b) };
}

/** A canvas- and CSS-safe colour string. */
export function css(c: Rgb, alpha = 1): string {
  if (alpha >= 1) return `rgb(${c.r}, ${c.g}, ${c.b})`;
  const a = Math.min(1, Math.max(0, alpha));
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${Number(a.toFixed(3))})`;
}

/**
 * Maps resolved tokens onto the library's theme keys, over `base` (the library's light or dark theme, which
 * keeps the keys the editor does not use: annotations, piano roll, loop region). Null when a required token is
 * missing or not a colour, so the caller falls back to the library's own theme.
 */
export function buildDawTheme(
  tokens: RawTokens,
  mode: ThemeMode,
  base: WaveformTheme,
  options: BuildOptions = {}
): WaveformTheme | null {
  const c = {} as Record<TokenName, Rgb>;
  for (const name of TOKEN_NAMES) {
    const rgb = parseHsl(tokens[name]);
    if (!rgb) return null;
    c[name] = rgb;
  }
  const bars = c["chart-2"];
  const dark = mode === "dark";
  const theme: WaveformTheme = {
    ...base,
    waveformDrawMode: "inverted",
    // Inverted: outline = the clip's background, fill = the bars. The teal chart colour reads on card and on its
    // tinted selected form in both modes.
    waveOutlineColor: css(c.card),
    waveFillColor: css(bars),
    waveProgressColor: css(c.foreground, dark ? 0.18 : 0.12),
    selectedWaveOutlineColor: css(mix(c.card, bars, dark ? 0.28 : 0.2)),
    selectedWaveFillColor: css(mix(bars, c.foreground, dark ? 0.15 : 0)),
    selectedTrackControlsBackground: css(c.accent),
    selectedTrackBackground: css(mix(c.background, bars, dark ? 0.16 : 0.1)),
    timeColor: css(c["muted-foreground"]),
    timescaleBackgroundColor: css(c.background),
    playheadColor: css(c.primary),
    selectionColor: css(c["chart-1"], 0.35),
    clipHeaderBackgroundColor: css(mix(c.card, c.foreground, 0.1)),
    clipHeaderBorderColor: css(c.border),
    clipHeaderTextColor: css(c.foreground),
    selectedClipHeaderBackgroundColor: css(mix(c.card, bars, 0.35)),
    fadeOverlayColor: css(c.background, 0.55),
    backgroundColor: css(c.background),
    surfaceColor: css(c.card),
    borderColor: css(c.border),
    textColor: css(c.foreground),
    textColorMuted: css(c["muted-foreground"]),
    inputBackground: css(c.background),
    inputBorder: css(c.input),
    inputText: css(c.foreground),
    inputPlaceholder: css(c["muted-foreground"]),
    inputFocusBorder: css(c.ring),
    buttonBackground: css(c.primary),
    buttonText: css(c["primary-foreground"]),
    buttonBorder: css(c.primary),
    buttonHoverBackground: css(mix(c.primary, c.background, 0.15)),
    sliderTrackColor: css(c.input),
    sliderThumbColor: css(c.primary),
    tracksBackgroundColor: css(c.muted),
  };
  if (options.radius?.trim()) theme.borderRadius = options.radius.trim();
  if (options.fontFamily?.trim()) theme.fontFamily = options.fontFamily.trim();
  return theme;
}

/** The theme for the page as it is now: the app theme from the CSS variables, or the library's own when they cannot be read. */
export function resolveDawTheme(): WaveformTheme {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return defaultTheme;
  const root = document.documentElement;
  const dark = root.classList.contains("dark");
  const mode: ThemeMode = dark ? "dark" : "light";
  const fallback = dark ? darkTheme : defaultTheme;
  try {
    const style = getComputedStyle(root);
    const tokens: RawTokens = {};
    for (const name of TOKEN_NAMES) tokens[name] = style.getPropertyValue(`--${name}`).trim();
    const fontFamily = document.body ? getComputedStyle(document.body).fontFamily : "";
    return (
      buildDawTheme(tokens, mode, fallback, {
        radius: style.getPropertyValue("--radius"),
        fontFamily,
      }) ?? fallback
    );
  } catch {
    return fallback;
  }
}

/** Waveform-playlist theme object built from the app's Tailwind CSS variables (light and dark). Re-evaluated when the app theme changes. */
export function useDawTheme(): WaveformTheme {
  const [theme, setTheme] = useState<WaveformTheme>(resolveDawTheme);
  useEffect(() => {
    const update = () =>
      setTheme((prev) => {
        const next = resolveDawTheme();
        // Keep the same object when nothing changed, so the provider does not rebuild for nothing.
        return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
      });
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);
  return theme;
}
