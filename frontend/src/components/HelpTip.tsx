import React from "react";
import { CircleHelpIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A small (?) that explains something on hover or keyboard focus, for text that is useful once and then in the way.
 * The bubble is plain CSS (no portal), so it stays where the text was and works inside a popover.
 */
export const HelpTip = ({ children, label = "What is this?", className }: { children: React.ReactNode; label?: string; className?: string }) => (
  <span className={cn("group relative inline-flex align-middle", className)}>
    <button
      type="button"
      aria-label={label}
      className="rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CircleHelpIcon className="h-3.5 w-3.5" aria-hidden />
    </button>
    <span
      role="tooltip"
      className="pointer-events-none invisible absolute left-0 top-full z-50 mt-1.5 w-56 rounded-md border bg-popover px-2.5 py-1.5 text-xs font-normal leading-snug text-popover-foreground opacity-0 shadow-md transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
    >
      {children}
    </span>
  </span>
);
