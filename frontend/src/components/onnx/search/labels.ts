/** What each task code the catalog uses means: its short chip text and its full name. */

/** What each task means, in plain words. */
export const TASK_LABEL: Record<string, string> = {
  stt: "speech to text",
  tts: "text to speech",
  vad: "voice activity detection (finds where someone is speaking)",
  kws: "keyword spotting (listens for wake words)",
  speaker: "speaker id / diarization (who is speaking)",
  punctuation: "punctuation (adds it to a transcript)",
  enhancement: "noise removal",
  separation: "stem separation (splits voice and instruments)",
  "audio-convert": "audio to audio (voice conversion…)",
  "audio-gen": "music / sound generation",
  tagging: "sound classification",
};

/** The text on a task's chip: the two everyone knows stay codes, the rest are words. */
export const TASK_SHORT: Record<string, string> = {
  stt: "STT",
  tts: "TTS",
  vad: "Voice detect",
  kws: "Wake word",
  speaker: "Speaker",
  punctuation: "Punctuation",
  enhancement: "Denoise",
  separation: "Stems",
  "audio-convert": "Convert",
  "audio-gen": "Music/SFX",
  tagging: "Sound tags",
};

/** The full name of a task code ("tts" -> "Text to speech"); the code itself when there is none. */
export const taskName = (task: string): string => {
  const label = TASK_LABEL[task];
  return label ? label[0].toUpperCase() + label.slice(1) : task;
};

/** What hovering a chip says: the code the catalog and the API use, then its meaning. */
export const taskTitle = (task: string): string => (TASK_LABEL[task] ? `${task.toUpperCase()}: ${taskName(task)}` : task);

/**
 * The tasks to offer as filter chips, in a fixed order (speech first) with unknown ones last:
 * those the catalog counts, plus the selected one, so it can always be switched off.
 */
export const taskChoices = (counts: Record<string, number> | undefined, selected: string): string[] => {
  const present = new Set(Object.keys(counts ?? {}).filter((task) => task && (counts?.[task] ?? 0) > 0));
  if (selected) present.add(selected);
  const known = Object.keys(TASK_SHORT);
  return [...known.filter((task) => present.has(task)), ...[...present].filter((task) => !known.includes(task)).sort()];
};
