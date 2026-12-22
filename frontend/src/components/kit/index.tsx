/**
 * The layers of a listing page, so Installed, the catalog and the ONNX pages look like one app. The page's background
 * is a pale gradient (near black in dark), and a thin border on it is hardly visible, so there are three layers:
 *
 *   Page      the background, with the title.
 *   Section   a bordered panel: a white header band over a grey body.
 *   Card      one thing in a section: white, bordered, raised.
 *
 * Status is a Badge by tone, actions are Buttons by weight, and something the reader must know is a Notice.
 * Every class has its dark counterpart.
 */
import React from "react";
import { cn } from "../../lib/utils";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600";
const edge = "border border-gray-300 dark:border-gray-700";
const surface = "bg-white dark:bg-gray-800";

/** Class names for what a component here does not cover. */
export const kit = {
  focus,
  edge,
  surface,
  /** The grey a Card sits on, for a block that is not a Section. */
  well: "bg-gray-100 dark:bg-gray-900",
  ink: "text-gray-900 dark:text-gray-100",
  /** Running text. */
  prose: "text-sm text-gray-700 dark:text-gray-300",
  /** Secondary text: ids, counts, hints. */
  muted: "text-gray-600 dark:text-gray-400",
  link: "text-sky-800 underline underline-offset-2 hover:text-sky-950 dark:text-sky-300 dark:hover:text-sky-100",
  /** A text input or select. color-scheme: the browser's own popups follow the theme. */
  field: `rounded-md ${edge} bg-white px-2.5 py-1.5 text-sm text-gray-900 placeholder:text-gray-500 dark:bg-gray-950 dark:text-gray-100 dark:placeholder:text-gray-400 dark:[color-scheme:dark] ${focus}`,
  code: "rounded bg-gray-200 px-1 py-0.5 font-mono text-xs text-gray-800 dark:bg-gray-950 dark:text-gray-200",
};

/** A page: its title, one or two lines about it, actions on the right, and the sections. `wide` for tables and grids. */
export const Page = ({
  title,
  description,
  actions,
  wide,
  className,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  wide?: boolean;
  className?: string;
  children: React.ReactNode;
}) => (
  <div className={cn("flex w-full flex-col gap-5", wide ? "max-w-6xl" : "max-w-4xl", className)}>
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className={cn("text-2xl font-bold", kit.ink)}>{title}</h1>
        {description && <p className={cn("max-w-2xl", kit.prose)}>{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
    {children}
  </div>
);

/** A panel: a header band (title, count, actions) over a grey body that holds Cards. */
export const Section = ({
  title,
  count,
  description,
  actions,
  bodyClassName,
  className,
  onHeaderClick,
  children,
  ...rest
}: Omit<React.HTMLAttributes<HTMLElement>, "title"> & {
  title: React.ReactNode;
  count?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  bodyClassName?: string;
  /** Makes the whole title bar a click target (a button or link inside it keeps its own click). */
  onHeaderClick?: () => void;
}) => (
  <section className={cn("rounded-xl shadow-sm", edge, className)} {...rest}>
    <div
      className={cn("flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-gray-300 px-4 py-2.5 dark:border-gray-700", surface, onHeaderClick && "cursor-pointer select-none")}
      onClick={onHeaderClick && ((e) => !(e.target as HTMLElement).closest("button, a, input, select, label") && onHeaderClick())}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className={cn("flex flex-wrap items-center gap-2 text-base font-semibold", kit.ink)}>
          {title}
          {count !== undefined && count !== null && <Badge>{count}</Badge>}
        </h2>
        {description && <p className={cn("text-xs", kit.muted)}>{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
    <div className={cn("flex flex-col gap-2 rounded-b-xl p-3", kit.well, bodyClassName)}>{children}</div>
  </section>
);

export type Tone = "neutral" | "success" | "info" | "warning" | "danger" | "accent";

const BADGE: Record<Tone, string> = {
  neutral: "border-gray-300 bg-gray-100 text-gray-700 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200",
  success: "border-green-300 bg-green-100 text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-300",
  info: "border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-300",
  warning: "border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
  danger: "border-red-300 bg-red-100 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-300",
  accent: "border-violet-300 bg-violet-100 text-violet-900 dark:border-violet-800 dark:bg-violet-950 dark:text-violet-300",
};

export const Badge = ({ tone = "neutral", className, children, ...rest }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) => (
  <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", BADGE[tone], className)} {...rest}>
    {children}
  </span>
);

const STRIPE: Record<Tone, string> = {
  neutral: "border-l-4 border-l-gray-400 dark:border-l-gray-500",
  success: "border-l-4 border-l-green-600 dark:border-l-green-500",
  info: "border-l-4 border-l-sky-600 dark:border-l-sky-500",
  warning: "border-l-4 border-l-amber-500 dark:border-l-amber-500",
  danger: "border-l-4 border-l-red-600 dark:border-l-red-500",
  accent: "border-l-4 border-l-violet-600 dark:border-l-violet-500",
};

/** One thing in a Section. `stripe` colors its left edge by state (green: installed). */
export const Card = ({ stripe, className, children, ...rest }: React.HTMLAttributes<HTMLDivElement> & { stripe?: Tone }) => (
  <div className={cn("rounded-lg p-3 shadow-sm", edge, surface, stripe && STRIPE[stripe], className)} {...rest}>
    {children}
  </div>
);

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

const BUTTON: Record<ButtonVariant, string> = {
  primary: "border border-sky-700 bg-sky-700 text-white hover:bg-sky-800",
  secondary: "border border-gray-400 bg-white text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:hover:bg-gray-600",
  danger: "border border-red-300 bg-white text-red-800 hover:bg-red-50 dark:border-red-800 dark:bg-gray-800 dark:text-red-300 dark:hover:bg-red-950",
  ghost: "border border-transparent text-gray-800 hover:bg-gray-200 dark:text-gray-200 dark:hover:bg-gray-700",
};

/** The classes of a button, for a link that looks like one. */
export const buttonClass = (variant: ButtonVariant = "secondary", size: "sm" | "md" = "sm") =>
  cn(
    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium disabled:cursor-not-allowed disabled:opacity-50",
    size === "sm" ? "px-2.5 py-1 text-sm" : "px-4 py-2 text-sm",
    BUTTON[variant],
    focus,
  );

export const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" }>(
  ({ variant, size, className, type = "button", ...rest }, ref) => <button ref={ref} type={type} className={cn(buttonClass(variant, size), className)} {...rest} />,
);
Button.displayName = "Button";

const NOTICE: Record<Exclude<Tone, "neutral" | "accent">, string> = {
  info: "border-sky-300 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100",
  success: "border-green-300 bg-green-50 text-green-950 dark:border-green-800 dark:bg-green-950 dark:text-green-100",
  warning: "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100",
  danger: "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-200",
};

export const Notice = ({
  tone = "info",
  title,
  className,
  children,
  ...rest
}: Omit<React.HTMLAttributes<HTMLDivElement>, "title"> & { tone?: keyof typeof NOTICE; title?: React.ReactNode }) => (
  <div className={cn("rounded-lg border p-3 text-sm", NOTICE[tone], className)} {...rest}>
    {title && <p className="font-semibold">{title}</p>}
    {children}
  </div>
);

/** The search box at the top of a listing. `label` is also the placeholder. */
export const SearchInput = ({ value, onChange, label, className }: { value: string; onChange: (value: string) => void; label: string; className?: string }) => (
  <div className={cn("relative", className)}>
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={cn("pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2", kit.muted)}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path strokeLinecap="round" d="m20 20-3.5-3.5" />
    </svg>
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={label}
      aria-label={label}
      className={cn("w-full rounded-full border border-gray-400 bg-white py-2.5 pl-10 pr-4 text-sm text-gray-900 shadow-sm placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400", focus)}
    />
  </div>
);

/** A filter that is on or off, in a row of them. */
export const Chip = ({ active, count, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; count?: number }) => (
  <button
    type="button"
    aria-pressed={!!active}
    className={cn(
      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm",
      active
        ? "border-sky-700 bg-sky-700 text-white"
        : "border-gray-400 bg-white text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700",
      focus,
      className,
    )}
    {...rest}
  >
    {children}
    {count !== undefined && <span className="text-xs tabular-nums opacity-75">{count}</span>}
  </button>
);
