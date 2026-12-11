/** The full names behind the short codes the catalog uses for tasks and languages. */

/** What each task means, shown in the filter. */
export const TASK_LABEL: Record<string, string> = {
  tts: "text to speech",
  stt: "speech to text",
  vad: "voice activity",
  "audio-gen": "music / sound generation",
  "audio-convert": "audio to audio (voice conversion…)",
  enhancement: "noise removal",
  separation: "stem separation",
  speaker: "speaker id / diarization",
  punctuation: "punctuation",
  kws: "keyword spotting",
  tagging: "sound classification",
};

/** The full name of a task code ("tts" -> "Text to speech"); the code itself when there is none. */
export const taskName = (task: string): string => {
  const label = TASK_LABEL[task];
  return label ? label[0].toUpperCase() + label.slice(1) : task;
};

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
