import { languageChips } from "./languages";
import { chipPlain, muted } from "./styles";
import type { Entry } from "./types";

export const LANGUAGE_HEADER = "Language";

/** A chip per language (three at most, then "+n"), or "multilingual"; hovering gives the full names. */
export const LanguageCell = ({ entry }: { entry: Entry }) => {
  const { chips, more, multilingual, title } = languageChips(entry);
  return (
    <td className="pr-3">
      {(chips.length > 0 || multilingual) && (
        <span className="inline-flex items-center gap-1 whitespace-nowrap" title={title}>
          {chips.map((c) => (
            <span key={c} className={chipPlain}>
              {c}
            </span>
          ))}
          {more > 0 && <span className={`text-xs ${muted}`}>+{more}</span>}
          {multilingual && <span className={chipPlain}>multilingual</span>}
        </span>
      )}
    </td>
  );
};
