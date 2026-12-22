import { describe, expect, it } from "vitest";
import { FAMILIES, type Family } from "../data/families";
import { MODEL_GROUPS } from "../data/models";
import { aboutFamilies, aboutGroups } from "./groups";

describe("the About index", () => {
  it("lists the families that have a page, and only those", () => {
    const ids = aboutFamilies().map((f) => f.id);
    expect(ids).toContain("bark");
    expect(ids).toContain("bluetts");
    expect(ids.length).toBe(FAMILIES.filter((f) => f.library || f.about).length);
    expect(FAMILIES.filter((f) => !f.library && !f.about).every((f) => !ids.includes(f.id))).toBe(true);
  });

  it("groups them as the menu does, in menu order, and drops a group with none", () => {
    const groups = aboutGroups();
    expect(groups.map((g) => g.id)).toEqual(MODEL_GROUPS.map((g) => g.id).filter((id) => groups.some((g) => g.id === id)));
    const tts = groups.find((g) => g.id === "text-to-speech");
    expect(tts?.families.map((f) => f.id)).toContain("bluetts");
    for (const g of groups) for (const f of g.families) expect(f.group).toBe(g.id);
  });

  it("filters by name, case-insensitively, and finds nothing for a name that is not there", () => {
    const hits = aboutGroups(undefined, "BLUE").flatMap((g) => g.families.map((f) => f.id));
    expect(hits).toEqual(["bluetts"]);
    expect(aboutGroups(undefined, "no such model")).toEqual([]);
  });

  it("keeps a family's page in the list when it has one written in the app and none in the library", () => {
    const written: Family = { id: "x", title: "X", group: "text-to-speech", variants: [], about: { tagline: "t", summary: "s", facts: [], links: [] } };
    expect(aboutFamilies([written])).toEqual([written]);
  });
});

describe("BlueTTS", () => {
  const blue = FAMILIES.find((f) => f.id === "bluetts");

  it("is a text-to-speech family whose page is in the library, with no Python package to install", () => {
    expect(blue).toMatchObject({ title: "BlueTTS", group: "text-to-speech", library: true, variants: [] });
  });
});
