import React from "react";
import Link from "@/shims/link";
import { useRouter } from "@/shims/router";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  GithubIcon,
  MessageSquareIcon,
  MoonIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SettingsIcon,
  SunIcon,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { useTheme } from "@/lib/theme";
import type { Route } from "../Header";
import { MenuLabel, orderSoon, splitSoon } from "./labels";
import { SearchTrigger } from "./CommandPalette";
import { openSettings } from "../settings/SettingsDialog";
import { setSidebarCollapsed, useMenuStyle, useSidebarCollapsed, type MenuStyle } from "./menuStyle";

/* ------------------------------------------------------------------ shared */

const usePath = () => useRouter().asPath.split("?")[0];

/** The route is the page, or holds it somewhere below. */
const contains = (r: Route, path: string): boolean =>
  r.href === path || !!r.subroutes?.some((s) => contains(s, path));

const exact = (r: Route, path: string) => r.href === path;

const ItemLink = ({
  route,
  active,
  onClick,
  className,
}: {
  route: Route;
  active: boolean;
  onClick?: () => void;
  className?: string;
}) => (
  <Link
    href={route.href}
    target={route.target}
    onClick={onClick}
    data-active={active}
    className={cn(active ? "font-bold" : "hover:text-gray-400", className)}
  >
    <MenuLabel text={route.text} />
  </Link>
);

const barClass =
  "flex w-full items-center rounded bg-white p-2 shadow-sm dark:bg-gray-900";
const popClass =
  "absolute top-full z-30 mt-1 max-h-[70vh] overflow-auto rounded border bg-white p-2 text-left shadow-lg dark:bg-gray-900";

const useDismiss = (ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) => {
  React.useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
};

/** A box that opens below its trigger and is shifted sideways when it would leave the window. */
const Popover = ({
  open,
  children,
  rightAligned,
  className,
}: {
  open: boolean;
  children: React.ReactNode;
  rightAligned?: boolean;
  className?: string;
}) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const [shift, setShift] = React.useState(0);
  React.useLayoutEffect(() => {
    if (!open) return setShift(0);
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const edge = 8;
    let dx = 0;
    if (r.right > window.innerWidth - edge) dx = window.innerWidth - edge - r.right;
    if (r.left + dx < edge) dx = edge - r.left;
    setShift(dx);
  }, [open]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      style={shift ? { transform: `translateX(${shift}px)` } : undefined}
      className={cn(popClass, rightAligned ? "right-0" : "left-0", className)}
    >
      {children}
    </div>
  );
};

/* ------------------------------------------------------------------- rows */

/** The route the page belongs to at each level, as the stacked rows highlight it. */
const levels = (routes: Route[], asPath: string) => {
  const route = asPath.replace("/", "");
  const top =
    routes.find((r) => r.href.slice(1) === route) ||
    routes.find((r) => r.href.slice(1) === route.slice(0, route.lastIndexOf("/"))) ||
    routes.find((r) => r.href.slice(1) === route.slice(0, route.indexOf("/"))) ||
    // A page listed in a section's submenu whose URL does not start with the
    // section's (/extensions/huggingface_cache_manager under Tools).
    routes.find((r) => r.subroutes?.some((s) => s.href === `/${route}`));
  const inner =
    top?.subroutes?.find((r) => r.href.slice(1) === route) ||
    top?.subroutes?.find((r) => r.href.slice(1) === route.slice(0, route.lastIndexOf("/")));
  return { top, inner, asPath };
};

type RowItem = { route: Route; active: boolean };

const rowsOf = (routes: Route[], asPath: string): RowItem[][] => {
  const { top, inner } = levels(routes, asPath);
  const rows: RowItem[][] = [routes.map((route) => ({ route, active: top?.href === route.href }))];
  if (top?.subroutes)
    rows.push(orderSoon(top.subroutes).map((route) => ({ route, active: inner?.href === route.href })));
  if (inner?.subroutes)
    rows.push(orderSoon(inner.subroutes).map((route) => ({ route, active: route.href === asPath })));
  return rows;
};

const RowsMenu = ({ routes }: { routes: Route[] }) => {
  const asPath = useRouter().asPath;
  return (
    <>
      {rowsOf(routes, asPath).map((row, i) => (
        <div
          key={i}
          className={cn(barClass, "flex-wrap justify-center gap-x-4 gap-y-1")}
        >
          {row.map(({ route, active }) => (
            <ItemLink key={route.href + i} route={route} active={active} />
          ))}
        </div>
      ))}
    </>
  );
};

/* --------------------------------------------------------------- dropdown */

const DropList = ({
  routes,
  path,
  onPick,
}: {
  routes: Route[];
  path: string;
  onPick: () => void;
}) => {
  const { ready, soon } = splitSoon(routes);
  const item = (r: Route) =>
    r.subroutes?.length ? (
      <div key={r.href} className="mb-1 break-inside-avoid">
        <ItemLink
          route={r}
          active={exact(r, path)}
          onClick={onPick}
          className="block px-2 py-0.5 font-medium"
        />
        <div className="ml-3 border-l pl-2">
          <DropList routes={r.subroutes} path={path} onPick={onPick} />
        </div>
      </div>
    ) : (
      <ItemLink
        key={r.href}
        route={r}
        active={exact(r, path)}
        onClick={onPick}
        className="block whitespace-nowrap rounded px-2 py-0.5 hover:bg-gray-100 dark:hover:bg-gray-800"
      />
    );
  return (
    <>
      {ready.map(item)}
      {soon.length > 0 && (
        <div className="mt-1 break-inside-avoid px-2 pt-1 text-xs uppercase tracking-wide text-gray-400">
          Coming soon
        </div>
      )}
      {soon.map(item)}
    </>
  );
};

const DropItem = ({ route, path }: { route: Route; path: string }) => {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useDismiss(ref, open, () => setOpen(false));
  React.useEffect(() => setOpen(false), [path]);
  const nested = route.subroutes!.some((s) => s.subroutes?.length);
  return (
    <div ref={ref} className="relative flex items-center">
      <ItemLink route={route} active={contains(route, path)} />
      <button
        type="button"
        aria-label={`Show the pages of ${typeof route.text === "string" ? route.text : route.href}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="ml-0.5 rounded p-0.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <ChevronDownIcon className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      <Popover open={open} className="w-max min-w-[12rem] max-w-[min(40rem,92vw)]">
        <div className={nested ? "sm:columns-2 sm:gap-6" : undefined}>
          <DropList routes={route.subroutes!} path={path} onPick={() => setOpen(false)} />
        </div>
      </Popover>
    </div>
  );
};

const DropdownMenu = ({ routes }: { routes: Route[] }) => {
  const path = usePath();
  return (
    <div className={cn(barClass, "flex-wrap justify-center gap-x-4 gap-y-1")}>
      {routes.map((r) =>
        r.subroutes?.length ? (
          <DropItem key={r.href} route={r} path={path} />
        ) : (
          <ItemLink key={r.href} route={r} active={contains(r, path)} />
        ),
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ strip */

const ScrollRow = ({ items }: { items: RowItem[] }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const [edge, setEdge] = React.useState({ left: false, right: false });

  const measure = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdge({
      left: el.scrollLeft > 2,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
    });
  }, []);

  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = el.querySelector<HTMLElement>('[data-active="true"]');
    if (on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.offsetWidth / 2;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.map((i) => i.route.href + i.active).join("|")]);

  const by = (dir: number) =>
    ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.7, behavior: "smooth" });
  const arrow = "shrink-0 rounded p-0.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800";
  const fade = `linear-gradient(to right, ${edge.left ? "transparent, #000 24px" : "#000, #000 0"}, ${
    edge.right ? "#000 calc(100% - 24px), transparent" : "#000 100%, #000"
  })`;

  return (
    <div className={cn(barClass, "gap-1")}>
      <button
        type="button"
        aria-label="Scroll left"
        onClick={() => by(-1)}
        className={cn(arrow, !edge.left && "invisible")}
      >
        <ChevronLeftIcon className="h-4 w-4" />
      </button>
      <div
        ref={ref}
        onScroll={measure}
        style={{ maskImage: fade, WebkitMaskImage: fade }}
        className="flex min-w-0 flex-1 items-center gap-x-4 overflow-x-auto whitespace-nowrap px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map(({ route, active }) => (
          <ItemLink key={route.href} route={route} active={active} className="shrink-0" />
        ))}
      </div>
      <button
        type="button"
        aria-label="Scroll right"
        onClick={() => by(1)}
        className={cn(arrow, !edge.right && "invisible")}
      >
        <ChevronRightIcon className="h-4 w-4" />
      </button>
    </div>
  );
};

const StripMenu = ({ routes }: { routes: Route[] }) => {
  const asPath = useRouter().asPath;
  return (
    <>
      {rowsOf(routes, asPath).map((row, i) => (
        <ScrollRow key={i} items={row} />
      ))}
    </>
  );
};

/* --------------------------------------------------------------- overflow */

const GAP = 16; // gap-x-4
const MORE_WIDTH = 76; // the "More" button, with its gap

const OverflowRow = ({ items }: { items: RowItem[] }) => {
  const wrap = React.useRef<HTMLDivElement>(null);
  const copy = React.useRef<HTMLDivElement>(null);
  const [fit, setFit] = React.useState(items.length);
  const [open, setOpen] = React.useState(false);
  const moreRef = React.useRef<HTMLDivElement>(null);
  useDismiss(moreRef, open, () => setOpen(false));
  const path = usePath();
  React.useEffect(() => setOpen(false), [path]);

  const key = items.map((i) => i.route.href).join("|");
  const recompute = React.useCallback(() => {
    const room = wrap.current?.clientWidth;
    const kids = copy.current ? Array.from(copy.current.children) : [];
    if (!room || !kids.length) return;
    let used = 0;
    let n = 0;
    for (let i = 0; i < kids.length; i++) {
      const need = used + (i ? GAP : 0) + (kids[i] as HTMLElement).offsetWidth;
      const more = i < kids.length - 1 ? MORE_WIDTH : 0;
      if (need + more > room) break;
      used = need;
      n = i + 1;
    }
    setFit(n);
  }, [key]);

  React.useLayoutEffect(() => {
    recompute();
    const ro = new ResizeObserver(recompute);
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [recompute]);

  // The page you are on stays visible: it takes the last visible slot.
  let shown = items.slice(0, fit);
  let hidden = items.slice(fit);
  const at = hidden.findIndex((i) => i.active);
  if (at >= 0 && shown.length) {
    const swapped = hidden[at];
    hidden = [...hidden.slice(0, at), shown[shown.length - 1], ...hidden.slice(at + 1)];
    shown = [...shown.slice(0, -1), swapped];
  }

  return (
    <div className={cn(barClass, "relative justify-center")}>
      {/* An invisible copy of the whole row, to know how wide each item is. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-0 overflow-hidden">
        <div ref={copy} className="invisible flex w-max items-center gap-x-4 whitespace-nowrap">
          {items.map(({ route }) => (
            <span key={route.href}>
              <MenuLabel text={route.text} />
            </span>
          ))}
        </div>
      </div>
      <div ref={wrap} className="flex min-w-0 flex-1 items-center justify-center gap-x-4 whitespace-nowrap">
        {shown.map(({ route, active }) => (
          <ItemLink key={route.href} route={route} active={active} />
        ))}
        {hidden.length > 0 && (
          <div ref={moreRef} className="relative" style={{ minWidth: MORE_WIDTH - GAP }}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="inline-flex items-center gap-0.5 rounded px-1 text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              More ({hidden.length})
              <ChevronDownIcon className="h-4 w-4" />
            </button>
            <Popover open={open} rightAligned className="min-w-[12rem]">
              <DropList routes={hidden.map((h) => h.route)} path={path} onPick={() => setOpen(false)} />
            </Popover>
          </div>
        )}
      </div>
    </div>
  );
};

const OverflowMenu = ({ routes }: { routes: Route[] }) => {
  const asPath = useRouter().asPath;
  return (
    <>
      {rowsOf(routes, asPath).map((row, i) => (
        <OverflowRow key={i} items={row} />
      ))}
    </>
  );
};

/* ---------------------------------------------------------------- sidebar */

// Every page renders its own Template, so the sidebar is mounted again on each
// navigation; what the user opened and where they scrolled is kept out here.
const openGroups = new Set<string>();
let savedScroll = 0;

const TreeNode = ({ route, path, depth }: { route: Route; path: string; depth: number }) => {
  const has = !!route.subroutes?.length;
  const here = contains(route, path);
  const current = exact(route, path);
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
          <MenuLabel text={route.text} />
        </Link>
        {has && (
          <button
            type="button"
            aria-label={`${open ? "Collapse" : "Expand"} ${typeof route.text === "string" ? route.text : route.href}`}
            aria-expanded={open}
            onClick={toggle}
            className="mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-gray-700 dark:hover:text-gray-200"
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

/** Settings, GitHub, feedback and the theme, at the bottom of the sidebar; icons only on the thin rail. */
const SidebarFooter = ({ collapsed }: { collapsed: boolean }) => {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  const themeLabel = dark ? "Light mode" : "Dark mode";
  const row = cn(
    "flex items-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100",
    collapsed ? "h-8 w-8 justify-center" : "gap-2.5 px-2.5 py-1.5",
  );
  const icon = "h-4 w-4 shrink-0";
  const items: { href: string; label: string; icon: React.ReactNode }[] = [
    { href: "https://github.com/rsxdalv/tts-webui", label: "GitHub", icon: <GithubIcon className={icon} /> },
    {
      href: "https://forms.gle/2L62owhBsGFzdFBC8",
      label: "Feedback / Bug reports",
      icon: <MessageSquareIcon className={icon} />,
    },
  ];
  return (
    <div
      className={cn(
        "mt-auto flex shrink-0 flex-col gap-0.5 border-t p-2",
        collapsed && "items-center",
      )}
    >
      <button
        type="button"
        onClick={() => openSettings()}
        title={collapsed ? "Settings" : undefined}
        aria-label="Settings"
        className={cn(row, !collapsed && "w-full text-left")}
      >
        <SettingsIcon className={icon} />
        {!collapsed && <span>Settings</span>}
      </button>
      {items.map((i) => (
        <a
          key={i.href}
          href={i.href}
          target="_blank"
          rel="noreferrer"
          title={collapsed ? i.label : undefined}
          aria-label={i.label}
          className={row}
        >
          {i.icon}
          {!collapsed && <span className="truncate">{i.label}</span>}
        </a>
      ))}
      <button
        type="button"
        onClick={toggle}
        title={collapsed ? themeLabel : undefined}
        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
        className={cn(row, !collapsed && "w-full text-left")}
      >
        {dark ? <SunIcon className={icon} /> : <MoonIcon className={icon} />}
        {!collapsed && <span>{themeLabel}</span>}
      </button>
    </div>
  );
};

export const Sidebar = ({ routes }: { routes: Route[] }) => {
  const path = usePath();
  const collapsed = useSidebarCollapsed();
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = savedScroll;
  }, [collapsed]);
  const Icon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon;
  const label = collapsed ? "Show menu" : "Hide menu";
  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-white text-sm transition-[width] duration-200 dark:bg-gray-900 md:flex",
        collapsed ? "w-12" : "w-64",
      )}
    >
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b px-2",
          collapsed ? "justify-center" : "justify-between pl-4",
        )}
      >
        {!collapsed && (
          <Link href="/" className="truncate text-lg font-bold text-gray-900 dark:text-gray-100">
            TTS WebUI
          </Link>
        )}
        <button
          type="button"
          aria-label={label}
          title={label}
          aria-expanded={!collapsed}
          onClick={() => setSidebarCollapsed(!collapsed)}
          className="flex h-8 w-8 items-center justify-center rounded text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-800 dark:hover:text-gray-200"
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
  );
};

/* --------------------------------------------------------------- dispatch */

const BY_STYLE: Record<Exclude<MenuStyle, "sidebar">, React.ComponentType<{ routes: Route[] }>> = {
  rows: RowsMenu,
  dropdown: DropdownMenu,
  strip: StripMenu,
  overflow: OverflowMenu,
};

/** The menu under the header's title row, in the chosen layout. The sidebar is drawn by Template; here it leaves the rows for narrow windows. */
export const RouteMenu = ({ routes }: { routes: Route[] }) => {
  const style = useMenuStyle();
  if (style === "sidebar")
    return (
      <div className="flex w-full flex-col gap-y-2 md:hidden">
        <RowsMenu routes={routes} />
      </div>
    );
  const Menu = BY_STYLE[style];
  return <Menu routes={routes} />;
};
