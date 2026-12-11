import type { Entry } from "./types";

/** The build's marks as the Name column writes them (entry.variant_label). Stub: all of them. */
export const marksOf = (e: Entry): string => e.variant_label ?? "";
