import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardVoiceNpz } from "./CardBig";

// The Go Bark voices endpoint can return prompt metadata without a date.
const voice = {
  filename: "voices/a-stored.npz",
  url: "api/webui-generations/voices/a-stored.npz",
  prompt: "sample prompt",
};

describe("CardVoiceNpz", () => {
  it("keeps the voice usable when its metadata has no date", () => {
    const html = renderToStaticMarkup(<CardVoiceNpz generation={voice} />);

    expect(html).toContain("sample prompt");
    expect(html).toContain("Listen");
    expect(html).toContain("Run");
    expect(html).not.toContain("<time");
  });

  it("still renders a date when supplied", () => {
    const date = "2024-08-30_16-19-51";
    const html = renderToStaticMarkup(
      <CardVoiceNpz generation={{ ...voice, date }} />,
    );

    expect(html).toContain(`<time dateTime="${date}">`);
  });
});
