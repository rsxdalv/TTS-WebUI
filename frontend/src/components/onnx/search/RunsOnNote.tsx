import { muted } from "./styles";
import type { Result } from "./types";

const PREFIX = "sherpa-onnx ";

/** "All results run on …" for the engines of all the matches (name -> models), "" when there are none. */
export const enginesText = (engines: Record<string, number>) => {
  const [first, ...rest] = Object.entries(engines).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!first) return "";
  if (!rest.length) return `All results run on ${first[0]}.`;
  const short = (name: string) => (first[0].startsWith(PREFIX) && name.startsWith(PREFIX) ? name.slice(PREFIX.length) : name);
  const others = rest.map(([name, n]) => `${n.toLocaleString("en-US")} on ${short(name)}`).join(", ");
  return `All results run here: most on ${first[0]}, ${others}.`;
};

/** What is said once above the table instead of on every row, while only runnable models are listed. */
export const RunsOnNote = ({ result, runnableOnly }: { result: Result; runnableOnly: boolean }) => {
  const text = runnableOnly ? enginesText(result.engines ?? {}) : "";
  return text ? <p className={`${muted} text-xs mb-2`}>{text}</p> : null;
};
