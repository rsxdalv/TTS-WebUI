import { describe, expect, it } from "vitest";
import { tabsFromCatalog, withoutUv } from "./gradioTabs";

describe("(uv) in a catalog name", () => {
  it("is a badge, not part of the label, and the slug keeps the full name", () => {
    const tabs = tabsFromCatalog([
      { package_name: "p.gpt", name: "GPT-SoVITS (uv)", proxy: "native", extension_class: "text-to-speech" },
      { package_name: "p.maha", name: "Maha TTS", extension_class: "text-to-speech", tags: ["unstable"] },
    ]);
    const [gpt, maha] = tabs[0].children;
    expect(gpt).toMatchObject({ label: "GPT-SoVITS", slug: "gpt-sovits-uv", pkg: "p.gpt", tags: ["uv"] });
    expect(maha).toMatchObject({ label: "Maha TTS", tags: ["unstable"] });
  });

  it("only takes the ending", () => {
    expect(withoutUv("Kitten TTS (uv)")).toBe("Kitten TTS");
    expect(withoutUv("Tool (uv) pro")).toBe("Tool (uv) pro");
  });
});
