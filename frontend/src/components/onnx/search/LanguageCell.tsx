import { languageChips } from "./languages";
import type { Entry } from "./types";

export const LANGUAGE_HEADER = "Language";

const chip =
  "rounded-sm border border-gray-300 px-1 text-xs leading-5 text-gray-800 dark:border-gray-700 dark:text-gray-200";

/** A chip per language (three at most, then "+n"), or "multilingual"; hovering gives the full names. */
export const LanguageCell = ({ entry }: { entry: Entry }) => {
  const { chips, more, multilingual, title } = languageChips(entry);
  return (
    <td className="pr-3">
      {(chips.length > 0 || multilingual) && (
        <span className="inline-flex items-center gap-1 whitespace-nowrap" title={title}>
          {chips.map((c) => (
            <span key={c} className={chip}>
              {c}
            </span>
          ))}
          {more > 0 && <span className="text-xs text-gray-600 dark:text-gray-400">+{more}</span>}
          {multilingual && <span className={chip}>multilingual</span>}
        </span>
      )}
    </td>
  );
};
