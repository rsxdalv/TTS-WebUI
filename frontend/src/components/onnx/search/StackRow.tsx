import React from "react";
import { EntryRow } from "./EntryRow";
import { stackToggle } from "./styles";
import type { Entry, RowContext } from "./types";

/**
 * One row of the result: a model, or a stack of builds (entry.variants, two or more, entry itself included).
 * A stack shows one build (an installed one if there is one, so its Open is at hand, else the first in the
 * sort order) with a "4 variants" button. That button, like the row, opens the detail drawer, where the
 * builds are compared side by side.
 */
export const StackRow = ({ entry, ctx }: { entry: Entry; ctx: RowContext }) => {
  const builds = entry.variants ?? [];
  if (builds.length < 2) return <EntryRow entry={entry} ctx={ctx} />;

  const shown = builds.find((b) => b.package && ctx.installed[b.package]) ?? entry;
  // the build in the row may be one without the list of its siblings: the drawer needs the whole stack
  const open = () => ctx.onOpen({ ...shown, variants: builds });
  const label = `Compare the ${builds.length} variants of ${entry.title ?? entry.name}`;
  return (
    <EntryRow
      entry={shown}
      ctx={{ ...ctx, onOpen: open }}
      toggle={
        <button type="button" className={stackToggle} aria-haspopup="dialog" aria-label={label} title={label} onClick={open}>
          <span className="pl-0.5">{builds.length} variants</span>
        </button>
      }
    />
  );
};
