import { FAMILIES, type Family } from "../data/families";
import { MODEL_GROUPS } from "../data/models";

/** The families with an About page: one in the About library, or one written in the app (families.ts). */
export const aboutFamilies = (families: Family[] = FAMILIES): Family[] => families.filter((f) => f.library || f.about);

/**
 * The About pages grouped as the menu groups its models, in menu order, each group's pages by title. A group with no
 * About page is left out. Matching by title is case-insensitive, so "bark" finds Bark and "text" finds the groups' pages.
 */
export const aboutGroups = (families: Family[] = FAMILIES, query = "") => {
  const q = query.trim().toLowerCase();
  const pages = aboutFamilies(families).filter((f) => !q || f.title.toLowerCase().includes(q) || f.id.includes(q));
  return MODEL_GROUPS.map((g) => ({
    id: g.id,
    title: g.title,
    families: pages.filter((f) => f.group === g.id).sort((a, b) => a.title.localeCompare(b.title)),
  })).filter((g) => g.families.length > 0);
};
