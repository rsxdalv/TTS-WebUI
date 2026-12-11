import React from "react";
import Link from "@/shims/link";
import { useRouter } from "@/shims/router";
import {
  ChevronRightIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SettingsIcon,
  XIcon,
} from "lucide-react";
import { cn } from "../../lib/utils";
import type { Route } from "../Header";
import { MenuLabel, orderSoon } from "./labels";
import { contains, isCurrent } from "./activeRoute";
import { SearchTrigger } from "./CommandPalette";
import { GPUStatus } from "./GPUStatus";
import { VersionTag } from "./VersionTag";
import { openSettings } from "../settings/SettingsDialog";
import {
  closeSidebarDrawer,
  setSidebarCollapsed,
  useIsDesktop,
  useSidebarCollapsed,
  useSidebarDrawerOpen,
} from "./sidebarState";

/**
 * The menu: a tree of every page on the left, with search, GPU status and
 * Settings at the bottom (theme and links are sections of Settings). It folds to a thin rail from md up; below md it
 * is a drawer (the menu button of the top bar opens it).
 */

/** The address with its search string: a link can carry one. */
const usePath = () => useRouter().asPath;

// Every page renders its own Template, so the sidebar is mounted again on each
// navigation; what the user opened and where they scrolled is kept out here.
const openGroups = new Set<string>();
let savedScroll = 0;

const TreeNode = ({ route, path, depth }: { route: Route; path: string; depth: number }) => {
  const has = !!route.subroutes?.length;
  const here = contains(route, path);
  const current = isCurrent(route, path);
  const [open, setOpen] = React.useState(has && (here || openGroups.has(route.href)));
  React.useEffect(() => {
    if (here && has) {
      openGroups.add(route.href);
      setOpen(true);
    }
  }, [here, has]);
  const toggle = () => {
    if (open) openGroups.delete(route.href);
    else openGroups.add(route.href);
    setOpen(!open);
  };
  return (
    <li>
      <div
        className={cn(
          "group flex items-center rounded-md",
          current ? "bg-gray-100 dark:bg-gray-800" : "hover:bg-gray-50 dark:hover:bg-gray-800/60",
        )}
      >
        <Link
          href={route.href}
          target={route.target}
          data-active={current}
          className={cn(
            "min-w-0 flex-1 truncate rounded-md px-2.5 py-1.5 leading-5",
            current
              ? "font-semibold text-gray-900 dark:text-gray-100"
              : here
                ? "font-medium text-gray-800 dark:text-gray-200"
                : "text-gray-600 dark:text-gray-400",
          )}
        >
          <MenuLabel text={route.text} tags={route.tags} />
        </Link>
        {has && (
          <button
            type="button"
            aria-label={`${open ? "Collapse" : "Expand"} ${typeof route.text === "string" ? route.text : route.href}`}
            aria-expanded={open}
            onClick={toggle}
            className="mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-200"
          >
            <ChevronRightIcon className={cn("h-4 w-4 transition-transform", open && "rotate-90")} />
          </button>
        )}
      </div>
      {has && open && (
        <ul className="my-0.5 ml-3 space-y-0.5 border-l border-gray-200 pl-2 dark:border-gray-700">
          {orderSoon(route.subroutes!).map((s) => (
            <TreeNode key={s.href} route={s} path={path} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
};

/** GPU status and Settings, at the bottom of the sidebar; an icon only on the thin rail. */
const SidebarFooter = ({ collapsed }: { collapsed: boolean }) => (
  <div
    className={cn(
      "mt-auto flex shrink-0 flex-col gap-0.5 border-t p-2",
      collapsed && "items-center",
    )}
  >
    <GPUStatus collapsed={collapsed} />
    <button
      type="button"
      onClick={() => openSettings()}
      title={collapsed ? "Settings" : undefined}
      aria-label="Settings"
      className={cn(
        "flex items-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100",
        collapsed ? "h-8 w-8 justify-center" : "w-full gap-2.5 px-2.5 py-1.5 text-left",
      )}
    >
      <SettingsIcon className="h-4 w-4 shrink-0" />
      {!collapsed && <span>Settings</span>}
    </button>
  </div>
);

export const Sidebar = ({ routes }: { routes: Route[] }) => {
  const path = usePath();
  const desktop = useIsDesktop();
  const foldedByUser = useSidebarCollapsed();
  const drawerOpen = useSidebarDrawerOpen();
  // The thin rail is a desktop thing; the drawer always shows the whole menu.
  const collapsed = foldedByUser && desktop;
  const scroller = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = savedScroll;
  }, [collapsed, drawerOpen]);

  // Every page mounts its own sidebar, so a new page starts with the drawer shut.
  React.useEffect(() => {
    closeSidebarDrawer();
  }, []);
  React.useEffect(() => {
    if (!drawerOpen) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && closeSidebarDrawer();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [drawerOpen]);

  const Icon = desktop ? (collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon) : XIcon;
  const label = desktop ? (collapsed ? "Show menu" : "Hide menu") : "Close menu";
  return (
    <>
      {drawerOpen && (
        <div
          aria-hidden
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={closeSidebarDrawer}
        />
      )}
      <aside
        className={cn(
          "shrink-0 flex-col border-r bg-white text-sm dark:bg-gray-900",
          // below md: a drawer over the page
          "fixed inset-y-0 left-0 z-40 w-64 shadow-xl",
          drawerOpen ? "flex" : "hidden",
          // md and up: beside the page, sticky, foldable
          "md:sticky md:top-0 md:z-auto md:flex md:h-screen md:shadow-none md:transition-[width] md:duration-200",
          collapsed ? "md:w-12" : "md:w-64",
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 items-center border-b px-2",
            collapsed ? "justify-center" : "justify-between pl-4",
          )}
        >
          {!collapsed && (
            <span className="flex min-w-0 items-baseline gap-1.5">
              <Link href="/" className="truncate text-lg font-bold text-gray-900 dark:text-gray-100">
                TTS WebUI
              </Link>
              <VersionTag />
            </span>
          )}
          <button
            type="button"
            aria-label={label}
            title={label}
            aria-expanded={desktop ? !collapsed : true}
            onClick={() => (desktop ? setSidebarCollapsed(!collapsed) : closeSidebarDrawer())}
            className="flex h-8 w-8 items-center justify-center rounded-sm text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-800 dark:hover:text-gray-200"
          >
            <Icon className="h-5 w-5" />
          </button>
        </div>
        <div className={cn("shrink-0 px-2 pt-2", collapsed && "flex justify-center")}>
          <SearchTrigger compact={collapsed} />
        </div>
        {!collapsed && (
          <div
            ref={scroller}
            onScroll={(e) => {
              savedScroll = e.currentTarget.scrollTop;
            }}
            className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
          >
            <nav aria-label="Menu">
              <ul className="space-y-0.5">
                {routes
                  .filter((r) => r.href !== "/settings")
                  .map((r) => (
                    <TreeNode key={r.href} route={r} path={path} depth={0} />
                  ))}
              </ul>
            </nav>
          </div>
        )}
        <SidebarFooter collapsed={collapsed} />
      </aside>
    </>
  );
};
