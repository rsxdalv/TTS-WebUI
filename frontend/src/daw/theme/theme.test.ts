import { describe, expect, it, vi } from "vitest";

// The library is only needed for its two base themes; keep the test free of styled-components.
vi.mock("@waveform-playlist/ui-components", () => ({
  defaultTheme: { name: "library-default", annotationBoxBorder: "#a00", borderRadius: "4px", fontFamily: "serif" },
  darkTheme: { name: "library-dark", annotationBoxBorder: "#b00", borderRadius: "4px", fontFamily: "serif" },
}));

import { buildDawTheme, css, mix, parseHsl, TOKEN_NAMES, type RawTokens } from "./theme";
import { darkTheme, defaultTheme } from "@waveform-playlist/ui-components";

// Values from app/globals.css.
const LIGHT: RawTokens = {
  background: "0 0% 100%",
  foreground: "224 71.4% 4.1%",
  card: "0 0% 100%",
  muted: "220 14.3% 95.9%",
  "muted-foreground": "220 8.9% 38%",
  primary: "220.9 39.3% 11%",
  "primary-foreground": "210 20% 98%",
  border: "220 13% 91%",
  input: "220 6% 82%",
  accent: "220 14.3% 95.9%",
  ring: "224 71.4% 4.1%",
  "chart-1": "12 76% 61%",
  "chart-2": "173 58% 39%",
};
const DARK: RawTokens = {
  background: "0 0% 5.9%",
  foreground: "0 0% 96.1%",
  card: "0 0% 14.9%",
  muted: "0 0% 14.9%",
  "muted-foreground": "0 0% 63.9%",
  primary: "0 0% 96.1%",
  "primary-foreground": "0 0% 5.9%",
  border: "0 0% 25.1%",
  input: "0 0% 25.1%",
  accent: "0 0% 25.1%",
  ring: "0 0% 63.9%",
  "chart-1": "220 70% 50%",
  "chart-2": "160 60% 45%",
};

describe("parseHsl", () => {
  it("reads the space separated form the CSS variables use", () => {
    expect(parseHsl("0 0% 100%")).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseHsl("0 0% 0%")).toEqual({ r: 0, g: 0, b: 0 });
    expect(parseHsl("0 100% 50%")).toEqual({ r: 255, g: 0, b: 0 });
    expect(parseHsl("120 100% 25%")).toEqual({ r: 0, g: 128, b: 0 });
  });
  it("also reads commas, deg and an hsl() wrapper, and a negative hue", () => {
    expect(parseHsl("hsl(0, 100%, 50%)")).toEqual({ r: 255, g: 0, b: 0 });
    expect(parseHsl("240deg 100% 50%")).toEqual({ r: 0, g: 0, b: 255 });
    expect(parseHsl("-120 100% 50%")).toEqual({ r: 0, g: 0, b: 255 });
  });
  it("answers null for what is not a colour", () => {
    for (const bad of ["", "  ", "red", "#fff", "10 20 30", "10 20% 30", undefined, null]) {
      expect(parseHsl(bad as string | undefined)).toBeNull();
    }
  });
});

describe("mix and css", () => {
  it("mixes linearly and clamps t", () => {
    const black = { r: 0, g: 0, b: 0 };
    const white = { r: 255, g: 255, b: 255 };
    expect(mix(black, white, 0.5)).toEqual({ r: 128, g: 128, b: 128 });
    expect(mix(black, white, -1)).toEqual(black);
    expect(mix(black, white, 2)).toEqual(white);
  });
  it("writes rgb() and rgba()", () => {
    expect(css({ r: 1, g: 2, b: 3 })).toBe("rgb(1, 2, 3)");
    expect(css({ r: 1, g: 2, b: 3 }, 0.35)).toBe("rgba(1, 2, 3, 0.35)");
    expect(css({ r: 1, g: 2, b: 3 }, 1.5)).toBe("rgb(1, 2, 3)");
  });
});

describe("buildDawTheme", () => {
  const light = buildDawTheme(LIGHT, "light", defaultTheme)!;
  const dark = buildDawTheme(DARK, "dark", darkTheme)!;

  it("maps the tokens onto the library's keys as concrete colours", () => {
    expect(light.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(light.waveOutlineColor).toBe("rgb(255, 255, 255)"); // inverted: the clip background
    expect(light.waveformDrawMode).toBe("inverted");
    expect(dark.backgroundColor).toBe(css(parseHsl(DARK.background)!));
    for (const t of [light, dark]) {
      for (const [key, value] of Object.entries(t)) {
        if (typeof value === "string" && /^(rgb|rgba)\(/.test(value)) expect(value).not.toContain("var(");
      }
    }
  });

  it("differs between the modes and keeps the bars distinct from the clip background", () => {
    expect(dark.backgroundColor).not.toBe(light.backgroundColor);
    expect(dark.textColor).not.toBe(light.textColor);
    for (const t of [light, dark]) {
      expect(t.waveFillColor).not.toBe(t.waveOutlineColor);
      expect(t.selectedWaveFillColor).not.toBe(t.selectedWaveOutlineColor);
      expect(t.textColor).not.toBe(t.backgroundColor);
    }
  });

  it("keeps the keys it does not set from the base theme", () => {
    expect(light.annotationBoxBorder).toBe("#a00");
    expect(dark.annotationBoxBorder).toBe("#b00");
  });

  it("takes the radius and the font family when given, else the base's", () => {
    expect(light.borderRadius).toBe("4px");
    const t = buildDawTheme(LIGHT, "light", defaultTheme, { radius: " 0.5rem ", fontFamily: "Inter, sans-serif" })!;
    expect(t.borderRadius).toBe("0.5rem");
    expect(t.fontFamily).toBe("Inter, sans-serif");
    const blank = buildDawTheme(LIGHT, "light", defaultTheme, { radius: "  ", fontFamily: "" })!;
    expect(blank.fontFamily).toBe("serif");
  });

  it("answers null when a required token is missing or not a colour, so the caller falls back", () => {
    for (const name of TOKEN_NAMES) {
      const missing = { ...LIGHT };
      delete missing[name];
      expect(buildDawTheme(missing, "light", defaultTheme)).toBeNull();
      expect(buildDawTheme({ ...LIGHT, [name]: "var(--x)" }, "light", defaultTheme)).toBeNull();
    }
    expect(buildDawTheme({}, "dark", darkTheme)).toBeNull();
  });
});
