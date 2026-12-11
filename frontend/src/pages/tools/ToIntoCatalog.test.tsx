import { describe, expect, it } from "vitest";
import { catalogTarget } from "./ToIntoCatalog";

describe("the old listing addresses", () => {
  it("open the catalog with the Installed filter on, keeping search and hash", () => {
    expect(catalogTarget("?search=bark", "#x", true)).toBe("/tools/merged-catalog?search=bark&installed=1#x")
    expect(catalogTarget("", "#add-ons", true)).toBe("/add-ons");
    expect(catalogTarget("", "", true)).toBe("/tools/merged-catalog?installed=1");
  });
  it("open the catalog as it is, for the old extension catalog", () => {
    expect(catalogTarget("", "", false)).toBe("/tools/merged-catalog");
    expect(catalogTarget("?extension=x", "#add-from-json", false)).toBe("/tools/merged-catalog?extension=x#add-from-json");
  });
});
