import { describe, expect, it } from "vitest";
import { languageName } from "./languages";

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
