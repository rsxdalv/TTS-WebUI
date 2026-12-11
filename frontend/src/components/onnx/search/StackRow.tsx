import { EntryRow } from "./EntryRow";
import type { Entry, RowContext } from "./types";

/** Whether the page asks the catalog to stack builds of one model (stack=true). Unit 2 turns it on. */
export const STACK_DEFAULT = false;

/**
 * One row of the result: a model, or a stack of builds (entry.variants, two or more, entry itself included).
 * Unit 2 draws the stack: EntryRow takes `toggle` (before the name) and `variant` (a build inside the stack).
 */
export const StackRow = ({ entry, ctx }: { entry: Entry; ctx: RowContext }) => <EntryRow entry={entry} ctx={ctx} />;
