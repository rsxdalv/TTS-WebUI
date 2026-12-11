import { languageName } from "./languages";
import type { Entry } from "./types";

export const LANGUAGE_HEADER = "Language";

/** The language's code; hovering it gives the full name. */
export const LanguageCell = ({ entry }: { entry: Entry }) => (
  <td className="pr-3">{entry.language && <span title={languageName(entry.language)}>{entry.language}</span>}</td>
);
