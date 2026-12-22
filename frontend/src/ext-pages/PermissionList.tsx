import React from "react";
import { ChevronRightIcon, CodeIcon, NetworkIcon, ShieldCheckIcon, SlidersHorizontalIcon, type LucideIcon } from "lucide-react";
import { Badge, kit, type Tone } from "../components/kit";
import { cn } from "../lib/utils";
import type { Page } from "../schema-ui/contract";
import { permissionItems, permissionSummary, type PermissionItem } from "./permissions";
import type { ExtPageEntry } from "./types";

const ICON: Record<PermissionItem["id"], LucideIcon> = {
  page: ShieldCheckIcon,
  api: NetworkIcon,
  host: SlidersHorizontalIcon,
  code: CodeIcon,
};

const TONE: Record<PermissionItem["power"], Tone> = { high: "warning", some: "info", low: "neutral" };

const ICON_CLASS: Record<PermissionItem["power"], string> = {
  high: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  some: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300",
  low: "bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200",
};

/** One endpoint, capability or function: what it is, and the exact name of it in monospace. */
const Row = ({ id, row }: { id: PermissionItem["id"]; row: PermissionItem["rows"][number] }) => {
  // an endpoint reads "METHOD /path": the method is marked by what it can do
  const [method, path] = id === "api" ? row.value.split(" ", 2) : ["", row.value];
  return (
    <li className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-2 py-1.5 text-xs", kit.well)}>
      {method ? (
        <>
          <Badge tone={method === "GET" ? "info" : "warning"} className="w-12 justify-center rounded font-mono">
            {method}
          </Badge>
          <code className={cn("min-w-0 break-all font-mono", kit.ink)}>{path}</code>
          <span className={kit.muted}>as ext:{row.label}</span>
        </>
      ) : (
        <>
          <span className={cn("font-medium", kit.ink)}>{row.label}</span>
          <code className={cn("min-w-0 break-all font-mono", kit.muted)}>{path}</code>
        </>
      )}
      {row.note ? <span className={kit.muted}>· {row.note}</span> : null}
    </li>
  );
};

/** Everything a page may do, grouped: an icon, what it is in plain words, and the exact rows under it. */
export const PermissionList = ({ items }: { items: PermissionItem[] }) => (
  <ul className="flex flex-col divide-y divide-gray-200 dark:divide-gray-700">
    {items.map((item) => {
      const Icon = ICON[item.id];
      return (
        <li key={item.id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0" data-testid={`permission-${item.id}`}>
          <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", ICON_CLASS[item.power])}>
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={cn("text-sm font-semibold", kit.ink)}>{item.title}</span>
              {item.power === "high" ? <Badge tone="warning">powerful</Badge> : null}
            </div>
            <p className={cn("text-xs", kit.muted)}>{item.detail}</p>
            {item.rows.length ? (
              <ul className="mt-0.5 flex flex-col gap-1">
                {item.rows.map((row) => (
                  <Row key={`${row.label} ${row.value}`} id={item.id} row={row} />
                ))}
              </ul>
            ) : null}
          </div>
        </li>
      );
    })}
  </ul>
);

/** On a card: what the page may do as a few badges, and the full list when asked. */
export const Permissions = ({ entry, page }: { entry: ExtPageEntry; page?: Page }) => {
  const [open, setOpen] = React.useState(false);
  const items = permissionItems(entry, page);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className={cn("flex flex-wrap items-center gap-2 self-start rounded-md text-left", kit.focus)}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="permissions-toggle"
      >
        <span className={cn("flex items-center gap-1 text-xs font-semibold", kit.ink)}>
          <ChevronRightIcon className={cn("h-4 w-4 transition-transform", open && "rotate-90")} aria-hidden />
          Permissions
        </span>
        {permissionSummary(items).map((s) => (
          <Badge key={s.id} tone={TONE[s.power]}>
            {s.label}
          </Badge>
        ))}
      </button>
      {open ? (
        <div className={cn("rounded-lg p-3", kit.edge)}>
          <PermissionList items={items} />
        </div>
      ) : null}
    </div>
  );
};
