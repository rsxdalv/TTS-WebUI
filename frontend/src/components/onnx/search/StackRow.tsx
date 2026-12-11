import React from "react";
import { ChevronRightIcon } from "lucide-react";
import { EntryRow } from "./EntryRow";
import { muted } from "./styles";
import type { Entry, RowContext } from "./types";

/** Whether the page asks the catalog to stack builds of one model (stack=true). */
export const STACK_DEFAULT = true;

/**
 * One row of the result: a model, or a stack of builds (entry.variants, two or more, entry itself included).
 * A stack shows one build (an installed one if there is one, so its Open is at hand, else the first in the
 * sort order) behind a button with the count; opened, every build gets a row of its own below.
 */
export const StackRow = ({ entry, ctx }: { entry: Entry; ctx: RowContext }) => {
  const [open, setOpen] = React.useState(false);
  const builds = entry.variants ?? [];
  if (builds.length < 2) return <EntryRow entry={entry} ctx={ctx} />;

  const shown = builds.find((b) => b.package && ctx.installed[b.package]) ?? entry;
  const label = `${open ? "Hide" : "Show"} the ${builds.length} builds of ${entry.title ?? entry.name}`;
  return (
    <>
      <EntryRow
        entry={shown}
        ctx={ctx}
        toggle={
          <button
            type="button"
            className={`mr-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-sm border pl-0.5 pr-1 align-middle text-xs tabular-nums ${muted}`}
            aria-expanded={open}
            aria-label={label}
            title={label}
            onClick={() => setOpen((o) => !o)}
          >
            <ChevronRightIcon className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
            {builds.length}
          </button>
        }
      />
      {open && builds.map((b) => <EntryRow key={`${b.origin}/${b.name}`} entry={b} ctx={ctx} variant />)}
    </>
  );
};
