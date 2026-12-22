import { describe, expect, it } from "vitest";
import { languageChoices } from "./LanguageFilter";

describe("languageChoices", () => {
  it("names the languages, most common first, without the junk", () => {
    expect(languageChoices({ de: 130, en: 900, asr: 37, ljs: 1, "": 5 })).toEqual([
      { code: "en", label: "English (900)" },
      { code: "de", label: "German (130)" },
    ]);
  });
  it("counts two codes of one language together", () => {
    expect(languageChoices({ deu: 1, de: 130 })).toEqual([{ code: "de", label: "German (131)" }]);
  });
  it("is empty before the facets arrive", () => {
    expect(languageChoices(undefined)).toEqual([]);
  });
});
