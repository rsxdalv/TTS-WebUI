import { CATEGORIES } from "../model";

/** The entries are the behavior piece's `Extension` (../types); this file holds only what the drawing adds. */
export type ViewMode = "grid" | "list";

/** The tab label of an `extension_class`, or the class itself when it has no tab. */
export function categoryLabel(cls: string): string {
  return CATEGORIES.find((c) => c.key === cls.toLowerCase())?.label ?? cls;
}
