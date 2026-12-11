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

/** The full name of a task code; the code itself when there is none. */
export const taskName = (task: string): string => TASK_LABEL[task] ?? task;

/** The full name of a language code (en, en_US, multi); the code itself when there is none. Unit 7 fills this in. */
export const languageName = (code: string): string => code;
