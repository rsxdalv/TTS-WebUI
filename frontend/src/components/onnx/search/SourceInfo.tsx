import { InfoIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { errorColor, muted, popover } from "./styles";
import type { SourceStatus } from "./types";

/**
 * The ⓘ beside the source filter: what each of the catalog's lists holds, and what is worth knowing about it, such
 * as Hugging Face listing only the most downloaded models. A click opens it, so it works by touch and keyboard.
 */
export const SourceInfo = ({ sources }: { sources?: SourceStatus[] }) => {
  if (!sources?.length) return null;
  const total = sources.reduce((n, s) => n + s.count, 0);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`${muted} rounded-sm p-1 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-sky-600 dark:hover:text-gray-100`}
          aria-label="About the sources"
          title="About the sources"
        >
          <InfoIcon className="h-4 w-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent className={`${popover} max-h-80 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto`}>
        <b>
          {sources.length} source{sources.length === 1 ? "" : "s"}, {total} models listed
        </b>
        <ul className="flex flex-col gap-1.5">
          {sources.map((s) => (
            <li key={s.name} className="break-words">
              {s.name}: <span className="tabular-nums">{s.count}</span>
              {s.warning && <div className={muted}>{s.warning}</div>}
              {s.last_error && (
                <div className={errorColor}>
                  {s.stale ? "stale, " : ""}
                  {s.last_error}
                </div>
              )}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
};
