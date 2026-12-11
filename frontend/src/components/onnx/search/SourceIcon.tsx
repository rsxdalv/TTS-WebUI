import { muted } from "./styles";
import type { Entry } from "./types";

/** Where a row comes from, beside its name. `variant`: the row is one build inside an opened stack. */
export const SourceIcon = ({ entry: e, variant }: { entry: Entry; variant?: boolean }) =>
  e.origin === "huggingface" && !variant ? (
    <span className={`ml-2 text-xs ${muted}`} title="Hugging Face repo, by this author">
      HF · {e.name.split("/")[0]}
    </span>
  ) : null;
