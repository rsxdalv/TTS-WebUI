import { describe, expect, it } from "vitest";
import { languageChips, languageName } from "./languages";

describe("languageName", () => {
  it("names a language, with its region when the code has one", () => {
    expect(languageName("en")).toBe("English");
    expect(languageName("en_US")).toBe("English (United States)");
    expect(languageName("yue")).toBe("Cantonese");
  });

  it("names the catalog's own codes", () => {
    expect(languageName("multi")).toBe("Multiple languages");
    expect(languageName("wu")).toBe("Wu Chinese");
    expect(languageName("fa_en")).toBe("Persian and English");
  });

  it("keeps what is not a language", () => {
    for (const code of ["", "asr", "tdt_ctc", "ljs", "zzz", "not a code"]) expect(languageName(code)).toBe(code);
  });
});

describe("languageChips", () => {
  it("shows three codes and counts the rest", () => {
    const c = languageChips({ language: "zh", languages: ["zh", "en", "ja", "ko", "yue"], multilingual: true });
    expect(c.chips).toEqual(["zh", "en", "ja"]);
    expect(c.more).toBe(2);
    expect(c.multilingual).toBe(false);
    expect(c.title).toBe("Chinese, English, Japanese, Korean, Cantonese");
  });
  it("says multilingual when the languages are not listed", () => {
    expect(languageChips({ language: "", multilingual: true })).toMatchObject({ chips: [], more: 0, multilingual: true });
    expect(languageChips({ language: "multi", multilingual: true })).toMatchObject({ chips: [], multilingual: true });
  });
  it("keeps the region of a single language", () => {
    expect(languageChips({ language: "en_US", languages: ["en"] })).toMatchObject({
      chips: ["en-US"],
      title: "English (United States)",
    });
  });
  it("falls back to the one language an older server sends, and is empty without any", () => {
    expect(languageChips({ language: "de" }).chips).toEqual(["de"]);
    expect(languageChips({ language: "" })).toMatchObject({ chips: [], multilingual: false });
  });
});
