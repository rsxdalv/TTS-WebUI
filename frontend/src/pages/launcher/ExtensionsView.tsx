// ExtensionsView is the body of the Installed page (/tools/installed, scope "extensions") and of the Platforms page
// (/extensions/platforms, scope "platforms": what installs and engines run on, with the disk and system checks). The list,
// the operations and their progress are in ./extensions, which the merged catalog and Only Installed use too. The page
// is the same on both ports; where this one cannot change something, its buttons are disabled and a notice says so once.
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PlatformRows } from "./PlatformRows";
import { SystemChecks } from "./SystemChecks";
import {
  AudioCppBuildPicker,
  ExtensionActions,
  GROUP_ORDER,
  OperationDialog,
  ReadOnlyNotice,
  blocker,
  isInstalled,
  isPlatformEntry,
  matchesText,
  platformGroup,
  requirementText,
  statusOf,
  useExtensions,
  type Ext,
  type ExtensionsStore,
} from "./extensions";
import { Badge, Button, Card, Chip, Notice, SearchInput, Section, kit, type Tone } from "../../components/kit";
import { cn } from "../../lib/utils";

export { platformGroup };

/** Which entries a view lists: the platforms (and the host), or everything else. */
export type ExtensionsScope = "extensions" | "platforms";

// How many rows of a group show before "Show more" (a search, or picking the group, shows every one).
const TOP = 3;

// What each group runs on, under its title.
const ABOUT: Record<string, string> = {
  Platforms: "Installed before the extensions that need them.",
  Python: "Run in Python: in an own venv, or in the main environment.",
  ONNX: "Run by the sherpa-onnx runtime on the CPU. No Python.",
  "audio.cpp": "GGUF models run by the audio.cpp server. No Python.",
  Decorators: "Hooks that change what other extensions do.",
};

const stripeOf = (e: Ext): Tone | undefined => (!isInstalled(e) ? undefined : e.disabled ? "warning" : e.builtin ? "info" : "success");

/**
 * One entry: what it is and its state on the left, its actions top right, the rest behind Details. `quiet` leaves out the
 * requirements an install brings with it, for a page that says so once.
 */
export function ExtensionRow({ entry: e, store, quiet = false }: { entry: Ext; store: ExtensionsStore; quiet?: boolean }) {
  const status = statusOf(e);
  // Met requirements are noise on every row; what is missing is worth a line.
  const missing = e.builtin || e.onnx_model ? [] : e.requirements_state.filter((r) => r.state === "missing" && !(quiet && r.installable));
  return (
    <Card stripe={stripeOf(e)} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 py-0.5">
          <h3 className={cn("font-semibold", kit.ink)}>{e.name}</h3>
          <Badge tone={status.tone}>{status.label}</Badge>
          {e.validation === "unvalidated" && (
            <Badge tone="warning" title="Installs and starts; no audio checked">
              unvalidated
            </Badge>
          )}
        </div>
        <ExtensionActions entry={e} store={store} className="ml-auto max-w-full" />
      </div>
      {e.description && (
        <p className={cn(kit.prose, "line-clamp-2")} title={e.description}>
          {e.description}
        </p>
      )}
      {missing.length > 0 && (
        <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
          Needs {missing.map(requirementText).join(", ")}
          {blocker(e) && !isPlatformEntry(e) && (
            <>
              {" · "}
              <Link className={kit.link} to="/extensions/platforms">
                Platforms
              </Link>
            </>
          )}
        </p>
      )}
      <AudioCppBuildPicker entry={e} store={store} />
      <details className={cn("text-xs", kit.muted)}>
        <summary className={cn("w-fit cursor-pointer select-none rounded", kit.focus)}>Details</summary>
        <dl className="mt-1.5 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
          <dt>Package</dt>
          <dd className="break-all">
            <code className={kit.code}>{e.package_name}</code>
          </dd>
          {e.proxy === "native" && (
            <>
              <dt>Environment</dt>
              <dd>its own venv</dd>
            </>
          )}
          {e.requirements_state.length > 0 && !e.builtin && (
            <>
              <dt>Requires</dt>
              <dd>{e.requirements_state.map(requirementText).join(", ")}</dd>
            </>
          )}
          {e.website && (
            <>
              <dt>Website</dt>
              <dd className="break-all">
                <a className={kit.link} href={e.website} target="_blank" rel="noreferrer">
                  {e.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
                </a>
              </dd>
            </>
          )}
        </dl>
      </details>
    </Card>
  );
}

/** `jump`: more to reach from the row of filters (the Installed page's Add-ons part). `onListed`: the list is drawn. */
export function ExtensionsView({ scope = "extensions", jump, onListed }: { scope?: ExtensionsScope; jump?: React.ReactNode; onListed?: () => void }) {
  const store = useExtensions();
  const { data, error, entries, canManage, busy, reload } = store;
  const listed = !!data || !!error;
  React.useEffect(() => {
    if (listed) onListed?.();
    // once, when the list arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listed]);
  const [filter, setFilter] = useState("");
  const [only, setOnly] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const platforms = scope === "platforms";

  const groups = useMemo(() => {
    const out = new Map<string, Ext[]>();
    for (const e of entries) {
      if (isPlatformEntry(e) !== platforms) continue;
      if (!matchesText(e, filter)) continue;
      const key = platforms ? "Platforms" : platformGroup(e);
      out.set(key, [...(out.get(key) ?? []), e]);
    }
    for (const list of out.values()) {
      list.sort((a, b) => Number(isInstalled(b)) - Number(isInstalled(a)) || a.name.localeCompare(b.name));
    }
    return [...out.entries()].sort(([a], [b]) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b));
  }, [entries, filter, platforms]);

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!data) return <p className={cn("text-sm", kit.muted)}>Reading extensions…</p>;

  // A picked group that the search left empty counts as "All".
  const picked = groups.some(([g]) => g === only) ? only : "";
  const searching = !!filter.trim();

  return (
    <div className="flex flex-col gap-4">
      <ReadOnlyNotice store={store} />
      {data.requires_error && <Notice tone="danger">{data.requires_error}</Notice>}
      {data.warning && <Notice tone="warning">{data.warning}</Notice>}
      <div className="flex flex-col gap-2">
        <SearchInput value={filter} onChange={setFilter} label={platforms ? "Search platforms" : "Search extensions"} />
        {!platforms && groups.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Show one group">
            <Chip active={!picked} onClick={() => setOnly("")}>
              All
            </Chip>
            {groups.map(([group, list]) => (
              <Chip key={group} active={picked === group} count={list.length} onClick={() => setOnly(picked === group ? "" : group)}>
                {group}
              </Chip>
            ))}
            {jump && <span className="ml-auto">{jump}</span>}
          </div>
        )}
      </div>
      {groups.length === 0 && (searching || !platforms) && (
        <p className={cn("text-sm", kit.muted)} data-testid="no-extensions">
          {searching ? `No ${platforms ? "platform" : "extension"} matches "${filter.trim()}".` : "No extensions are listed."}
        </p>
      )}
      {groups
        .filter(([group]) => !picked || group === picked)
        .map(([group, list]) => {
          // The Installed page shows the top few of each platform; a search, a picked group or Show more shows the rest.
          const collapsible = !platforms && !searching && !picked && list.length > TOP;
          const trimmed = collapsible && !expanded[group];
          const shown = trimmed ? list.slice(0, TOP) : list;
          const installed = list.filter(isInstalled).length;
          return (
            <Section
              key={group}
              data-testid={`group-${group}`}
              title={group}
              count={platforms ? undefined : `${installed} installed of ${list.length}`}
              description={ABOUT[group]}
              actions={
                group === "ONNX" ? (
                  <Link className={cn("text-xs", kit.link)} to="/extensions/onnx-search">
                    Find more in the ONNX searcher
                  </Link>
                ) : group === "audio.cpp" ? (
                  <Link className={cn("text-xs", kit.link)} to="/extensions/audiocpp-search">
                    Find more in the audio.cpp searcher
                  </Link>
                ) : undefined
              }
            >
              {shown.map((e) => (
                <ExtensionRow key={e.package_name} entry={e} store={store} />
              ))}
              {collapsible && (
                <Button className="self-center" onClick={() => setExpanded((x) => ({ ...x, [group]: !x[group] }))} data-testid={`more-${group}`}>
                  {trimmed ? `Show ${list.length - TOP} more` : "Show fewer"}
                </Button>
              )}
            </Section>
          );
        })}
      {/* The disk and the system checks are read from the launcher (the control port); elsewhere they are drawn, disabled. */}
      {platforms && <PlatformRows installing={!!busy} onChanged={reload} filter={filter} readOnly={!canManage} />}
      {platforms && <SystemChecks filter={filter} readOnly={!canManage} />}
      {!platforms && data.platform_ready && (
        <p className={cn("text-xs", kit.muted)}>
          Extensions that run in-process install into <strong>{data.platform}</strong>. Engines with their own venv, ONNX and audio.cpp models do not use
          it.
        </p>
      )}
      <OperationDialog store={store} />
    </div>
  );
}
