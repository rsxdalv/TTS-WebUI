import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SampleButton, SamplePlayer } from "./SampleButton";
import type { Entry } from "./types";

const entry = (sample_url?: string) => ({ name: "vits-piper-en_US-amy-low", title: "Amy", sample_url }) as Entry;

describe("TTS sample", () => {
  it("draws nothing without a sample", () => {
    expect(renderToStaticMarkup(<SampleButton entry={entry()} />)).toBe("");
    expect(renderToStaticMarkup(<SamplePlayer entry={entry()} />)).toBe("");
  });

  it("offers a button in a row and a player that loads nothing until played", () => {
    const url = "https://example.test/amy.mp3";
    expect(renderToStaticMarkup(<SampleButton entry={entry(url)} />)).toContain('aria-label="Play a sample of Amy"');
    const player = renderToStaticMarkup(<SamplePlayer entry={entry(url)} />);
    expect(player).toContain(`src="${url}"`);
    expect(player).toContain('preload="none"');
  });
});
