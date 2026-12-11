import {
  Activity,
  ArrowLeftRight,
  AudioLines,
  Ear,
  Mic,
  Music,
  Pilcrow,
  Sparkles,
  Split,
  Tag,
  Users,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { TASK_SHORT, taskTitle } from "./labels";

/** Icon and colour per task. Dark text on a pale fill, and the reverse in dark mode. */
const LOOK: Record<string, [LucideIcon, string]> = {
  stt: [Mic, "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200"],
  tts: [Volume2, "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200"],
  vad: [Activity, "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"],
  kws: [Ear, "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"],
  speaker: [Users, "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200"],
  punctuation: [Pilcrow, "bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-200"],
  enhancement: [Sparkles, "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200"],
  separation: [Split, "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200"],
  "audio-convert": [ArrowLeftRight, "bg-fuchsia-100 text-fuchsia-900 dark:bg-fuchsia-950 dark:text-fuchsia-200"],
  "audio-gen": [Music, "bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-200"],
  tagging: [Tag, "bg-lime-100 text-lime-900 dark:bg-lime-950 dark:text-lime-200"],
};
const OTHER: [LucideIcon, string] = [AudioLines, "bg-gray-200 text-gray-900 dark:bg-gray-800 dark:text-gray-200"];

const shape = "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium";

/** The chip's classes, for something that is not a plain chip (the filter's buttons). */
export const taskChipClass = (task: string) => `${shape} ${(LOOK[task] ?? OTHER)[1]}`;

/** The inside of a chip: the task's icon and short name. */
export const TaskChipContent = ({ task }: { task: string }) => {
  const Icon = (LOOK[task] ?? OTHER)[0];
  return (
    <>
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      {TASK_SHORT[task] ?? task}
    </>
  );
};

/** A task as a coloured chip; hovering it says what it stands for. */
export const TaskChip = ({ task }: { task: string }) => (
  <span className={taskChipClass(task)} title={taskTitle(task)}>
    <TaskChipContent task={task} />
  </span>
);
