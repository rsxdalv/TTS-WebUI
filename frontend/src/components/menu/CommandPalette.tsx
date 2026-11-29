import React from "react";
import { SearchIcon } from "lucide-react";
import { useRouter } from "@/shims/navigation";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "../../lib/utils";
import type { Route } from "../Header";
import { MenuLabel } from "./labels";
import { openSettings, sectionOfPath } from "../settings/SettingsDialog";

/**
 * The floating command palette of the sidebar layout: every page of the menu,
 * searchable. Opened by Ctrl/Cmd+K or by the search button of the sidebar
 * (openCommandPalette), from anywhere.
 */
const EVENT = "tts-webui-command-palette";

export const openCommandPalette = () => window.dispatchEvent(new Event(EVENT));

const shortcut = () =>
  /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";

type Entry = { route: Route; parent?: Route };

const flatten = (routes: Route[]): Entry[] =>
  routes.flatMap((r) => [
    { route: r },
    ...(r.subroutes ?? []).flatMap((s) => [
      { route: s, parent: r },
      ...(s.subroutes ?? []).map((t) => ({ route: t, parent: s })),
    ]),
  ]);

const textOf = (r: Route) => (typeof r.text === "string" ? r.text : r.href);

/** The sidebar's search button: a field when there is room, an icon on the thin rail. */
export const SearchTrigger = ({ compact, className }: { compact?: boolean; className?: string }) =>
  compact ? (
    <button
      type="button"
      aria-label="Search"
      title={`Search (${shortcut()})`}
      onClick={openCommandPalette}
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-800 dark:hover:text-gray-200",
        className,
      )}
    >
      <SearchIcon className="h-4 w-4" />
    </button>
  ) : (
    <button
      type="button"
      onClick={openCommandPalette}
      className={cn(
        "flex h-9 w-full items-center gap-2 rounded-md border bg-gray-50 px-2.5 text-sm text-gray-500 hover:bg-gray-100 dark:bg-gray-800/60 dark:hover:bg-gray-800",
        className,
      )}
    >
      <SearchIcon className="h-4 w-4 shrink-0" />
      <span className="flex-1 truncate text-left">Search…</span>
      <kbd className="rounded-sm border bg-white px-1.5 font-mono text-[10px] text-gray-500 dark:bg-gray-900">
        {shortcut()}
      </kbd>
    </button>
  );

export const CommandPalette = ({ routes }: { routes: Route[] }) => {
  const [open, setOpen] = React.useState(false);
  const router = useRouter();

  React.useEffect(() => {
    const show = () => setOpen(true);
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener(EVENT, show);
    document.addEventListener("keydown", key);
    return () => {
      window.removeEventListener(EVENT, show);
      document.removeEventListener("keydown", key);
    };
  }, []);

  const go = (route: Route) => {
    setOpen(false);
    // Settings is a window in this layout, not a page.
    if (route.href.startsWith("/settings")) return openSettings(sectionOfPath(route.href));
    if (/^[a-z][a-z\d+.-]*:/i.test(route.href)) window.open(route.href, route.target ?? "_blank", "noreferrer");
    else router.push(route.href);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="top-[16%] max-w-xl translate-y-0 gap-0 overflow-hidden p-0 data-[state=closed]:slide-out-to-top-[10%] data-[state=open]:slide-in-from-top-[10%]">
        <DialogTitle className="sr-only">Search the menu</DialogTitle>
        <Command className="[&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 **:[[cmdk-input]]:h-12 **:[[cmdk-item]]:px-2 **:[[cmdk-item]]:py-2.5">
          <CommandInput placeholder="Go to a page…" />
          <CommandList className="max-h-[60vh]">
            <CommandEmpty>No pages found.</CommandEmpty>
            <CommandGroup heading="Pages">
              {flatten(routes).map(({ route, parent }) => (
                <CommandItem
                  key={(parent?.href ?? "") + "|" + route.href}
                  value={`${parent ? textOf(parent) + " > " : ""}${textOf(route)} ${route.href}`}
                  onSelect={() => go(route)}
                >
                  {parent && (
                    <span className="mr-1.5 text-muted-foreground">
                      <MenuLabel text={parent.text} tags={parent.tags} /> ›
                    </span>
                  )}
                  <MenuLabel text={route.text} tags={route.tags} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
};
