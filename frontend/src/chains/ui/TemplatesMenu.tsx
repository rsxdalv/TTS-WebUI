import { ArrowRightIcon, ChevronDownIcon, LayoutTemplateIcon } from "lucide-react";
import React from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { getNodeDef } from "../registry";
import type { templates as allTemplates } from "../templates";
import { CategoryIcon } from "./categoryIcons";

type Template = (typeof allTemplates)[number];

/** The shape of a template at a glance: the group icon of each node, left to right. */
const Shape = ({ template }: { template: Template }) => {
  const cats = [...template.graph.nodes]
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .flatMap((n) => {
      const c = getNodeDef(n.type)?.category;
      return c ? [c] : [];
    });
  return (
    <span className="flex flex-wrap items-center gap-1 text-muted-foreground" aria-hidden>
      {cats.map((c, i) => (
        <React.Fragment key={i}>
          {i > 0 && <ArrowRightIcon className="h-3 w-3 opacity-50" />}
          <CategoryIcon category={c} className="h-3.5 w-3.5" />
        </React.Fragment>
      ))}
    </span>
  );
};

/** "Templates" button with a menu of starting points: name, what it does, and its shape. */
export const TemplatesMenu = ({
  templates,
  onPick,
  disabled,
}: {
  templates: Template[];
  onPick: (template: Template) => void;
  disabled?: boolean;
}) => {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button
        size="sm"
        variant="outline"
        className="gap-1.5"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <LayoutTemplateIcon className="h-4 w-4" />
        Templates
        <ChevronDownIcon className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </Button>
      {open && (
        <div
          role="menu"
          aria-label="Templates"
          className="absolute left-0 top-full z-30 mt-1.5 w-80 max-w-[calc(100vw-2rem)] rounded-lg border bg-background p-1 shadow-xl"
        >
          <div className="px-2.5 pb-1 pt-1.5 text-xs font-semibold uppercase text-muted-foreground">
            Start from a template
          </div>
          {templates.map((t) => (
            <button
              key={t.name}
              type="button"
              role="menuitem"
              className="flex w-full flex-col gap-1 rounded-md px-2.5 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-hidden"
              onClick={() => {
                setOpen(false);
                onPick(t);
              }}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{t.name}</span>
                <Shape template={t} />
              </span>
              <span className="text-xs text-muted-foreground">{t.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
