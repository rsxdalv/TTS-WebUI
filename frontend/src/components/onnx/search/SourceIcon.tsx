import { Github } from "lucide-react";
import { isHuggingFace, sourceHint } from "./counts";
import { muted } from "./styles";
import type { Entry } from "./types";

/**
 * Where a row comes from, beside its name: a GitHub mark or "HF" (lucide has no Hugging Face mark), and for a
 * Hugging Face repo its author. `variant`: the row is one build inside an opened stack, which skips the author.
 */
export const SourceIcon = ({ entry: e, variant }: { entry: Entry; variant?: boolean }) => {
  const hf = isHuggingFace(e);
  const hint = sourceHint(e);
  return (
    <span className={`ml-2 inline-flex items-center gap-1 whitespace-nowrap align-middle text-xs ${muted}`} title={hint}>
      <span role="img" aria-label={hf ? "Hugging Face" : "GitHub"} className="inline-flex">
        {hf ? (
          <span className="rounded-sm border border-current px-0.5 text-[10px] font-semibold leading-3">HF</span>
        ) : (
          <Github aria-hidden className="h-3.5 w-3.5" />
        )}
      </span>
      {hf && !variant && <span>{e.name.split("/")[0]}</span>}
    </span>
  );
};
