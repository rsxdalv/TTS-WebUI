/** The searcher's shared class names: colors and contrast are set here, not in each part, for light and dark. */
const edge = "border border-gray-300 dark:border-gray-700";
const surface = "bg-white dark:bg-gray-900";
const ink = "text-gray-900 dark:text-gray-100";
const hoverFill = "hover:bg-gray-100 dark:hover:bg-gray-800";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600";
/** White on this passes contrast in both themes. */
const accent = "border border-sky-700 bg-sky-700 text-white";

/** Text inputs and selects. color-scheme: the browser's own popups (select list, datalist) follow the theme. */
export const field = `h-8 rounded-sm ${edge} ${surface} px-2 text-sm ${ink} placeholder:text-gray-500 dark:placeholder:text-gray-400 dark:[color-scheme:dark] ${focus}`;
export const checkbox = `h-4 w-4 accent-sky-700 dark:[color-scheme:dark] ${focus}`;
export const checkboxLabel = "flex items-center gap-1.5 text-sm";

const buttonShape = `rounded-sm px-2 py-0.5 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${focus}`;
export const button = `${buttonShape} ${edge} ${surface} ${ink} ${hoverFill}`;
/** The one action a row is for: Install. */
export const buttonPrimary = `${buttonShape} ${accent} hover:bg-sky-800`;

const pillShape = `rounded-full px-2.5 py-0.5 text-sm ${focus}`;
export const pill = `${pillShape} ${edge} ${surface} ${ink} ${hoverFill}`;
export const pillOn = `${pillShape} ${accent}`;

/** Secondary text: counts, hints, "not yet". */
export const muted = "text-gray-600 dark:text-gray-400";
/** Running text under a heading. */
export const prose = "text-sm text-gray-700 dark:text-gray-300";
export const errorColor = "text-red-700 dark:text-red-400";
export const okColor = "text-green-800 dark:text-green-400";
export const link = "text-sky-800 underline underline-offset-2 hover:text-sky-950 dark:text-sky-300 dark:hover:text-sky-100";
/** A value that opens more about itself on a click. */
export const detailTrigger = `rounded-sm text-left underline decoration-dotted underline-offset-2 hover:decoration-solid ${focus}`;
/** The clear (×) button inside a filter's input. */
export const clearButton = `absolute right-1.5 rounded-sm ${muted} hover:text-gray-900 dark:hover:text-gray-100 ${focus}`;
/** The count that opens a stack of builds. */
export const stackToggle = `mr-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-sm ${edge} ${surface} pl-0.5 pr-1 align-middle text-xs tabular-nums ${muted} ${hoverFill} ${focus}`;

/**
 * The one shape of every mark in the results (task, language, streaming, quantization); each adds its own
 * border and fill colors. A task chip has no visible border.
 */
export const chip = "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 text-xs leading-[18px]";
/** A chip that only names a value. */
export const chipPlain = `${chip} border-gray-300 text-gray-800 dark:border-gray-700 dark:text-gray-200`;

export const panel = `rounded-sm ${edge} ${surface} p-3 flex flex-col gap-2`;
export const popover = "flex w-72 flex-col gap-2 border-gray-300 text-sm dark:border-gray-700";
/** Program output: the install log, a pin snippet, a file list. */
export const codeBlock = "overflow-auto rounded-sm bg-gray-100 p-2 text-xs text-gray-900 dark:bg-gray-950 dark:text-gray-100";

export const tableHeadRow =
  "border-b-2 border-gray-300 text-left text-gray-700 dark:border-gray-700 dark:text-gray-300 [&>th]:whitespace-nowrap [&>th]:py-1.5 [&>th]:font-medium";
/** Striped and lit under the pointer, to follow a row across from its name to its buttons. */
export const tableRow =
  "cursor-pointer border-b border-gray-200 even:bg-gray-50 hover:bg-sky-100 aria-selected:bg-sky-100 dark:border-gray-800 dark:even:bg-white/[0.03] dark:hover:bg-sky-900/40 dark:aria-selected:bg-sky-900/40 [&>td]:py-1.5";
/** A build inside an opened stack, set apart from the models around it. */
export const tableVariantRow = "bg-black/[0.04] dark:bg-white/[0.04]";
