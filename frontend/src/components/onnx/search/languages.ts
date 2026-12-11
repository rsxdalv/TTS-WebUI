/** The full names behind the language codes the catalog uses. */

/** Words the catalog reads out of asset names as a language; some are real ISO codes ("asr" is Asuri), so they are not looked up. */
const NOT_A_LANGUAGE = new Set(["asr", "tdt", "ctc", "ct", "one", "red", "ljs"]);

/** Codes the browser does not know. */
const OWN_NAMES: Record<string, string> = { multi: "Multiple languages", wu: "Wu Chinese" };

const names = new Intl.DisplayNames(["en"], { type: "language", languageDisplay: "standard", fallback: "none" });

/** The name of one language tag (en, yue, en-US), or undefined when it is not one. */
const lookUp = (tag: string): string | undefined => {
  if (NOT_A_LANGUAGE.has(tag.split("-")[0])) return undefined;
  if (OWN_NAMES[tag]) return OWN_NAMES[tag];
  try {
    return names.of(tag);
  } catch {
    return undefined; // not shaped like a language tag
  }
};

/**
 * The full name of a language code: en_US -> "English (United States)", multi -> "Multiple languages",
 * fa_en (a model of two languages) -> "Persian and English"; the code itself when there is none.
 */
export const languageName = (code: string): string => {
  const [first, second, ...more] = code.split(/[_-]/);
  // A second part in lower case is another language; a region is in capitals (US), a script has four letters (Hans).
  if (second && more.length === 0 && /^[a-z]{2,3}$/.test(second)) {
    const a = lookUp(first);
    const b = lookUp(second);
    return a && b ? `${a} and ${b}` : code;
  }
  return lookUp(code.replace(/_/g, "-")) ?? code;
};

/** How many language chips a row shows before the rest become "+n". */
const CHIPS = 3;

/**
 * What the language column shows for a model: up to three codes and how many more, whether to say "multilingual"
 * (it speaks several but its name does not list them), and the full names for the tooltip.
 */
export const languageChips = (e: { language: string; languages?: string[]; multilingual?: boolean }) => {
  // An older standalone server sends only `language`.
  const codes = e.languages?.length ? e.languages : !e.multilingual && e.language ? [e.language] : [];
  // One language with its region keeps it: en-US and en-GB are different voices.
  const region = codes.length === 1 && /^[a-z]{2,3}_[A-Z]{2}$/.test(e.language);
  const multilingual = !!e.multilingual && codes.length < 2;
  const names = (region ? [e.language] : codes).map(languageName).join(", ");
  return {
    chips: region ? [e.language.replace("_", "-")] : codes.slice(0, CHIPS),
    more: Math.max(0, codes.length - CHIPS),
    multilingual,
    title: multilingual
      ? `Multilingual${names ? `, including ${names}` : " (the model's name does not list the languages)"}`
      : names,
  };
};
