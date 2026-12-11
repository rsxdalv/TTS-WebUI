import { describe, expect, it } from "vitest";
import { licenseChoices } from "./LicenseFilter";

describe("licenseChoices", () => {
  it("lists the most common license first, ties by id", () => {
    const choices = licenseChoices({ mit: 40, "apache-2.0": 900, "cc-by-4.0": 40, "": 3 });
    expect(choices.map((c) => c.id)).toEqual(["apache-2.0", "cc-by-4.0", "mit"]);
    expect(choices[0].label).toMatch(/\(900\)$/);
  });

  it("has no choices before the facets arrive", () => {
    expect(licenseChoices(undefined)).toEqual([]);
  });
});
