// ExtensionsView is the body of the Installed page (/tools/installed, scope "extensions") and of the Platforms page
// (/tools/platforms, scope "platforms": what installs and engines run on, with the disk and system checks). The list,
// the operations and their progress are in ./extensions, which the merged catalog and Only Installed use too. The list
// is the same on both ports; only the control port can change what is on it.
import { useMemo, useState } from "react";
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
  isPlatformEntry,
  matchesText,
  platformGroup,
  requirementText,
  statusOf,
  useExtensions,
  type Ext,
} from "./extensions";
import { Badge, Button, Card, Notice, SearchInput, Section, kit } from "../../components/kit";
import { cn } from "../../lib/utils";

export { platformGroup };

/** Which entries a view lists: the platforms (and the host), or everything else. */
export type ExtensionsScope = "extensions" | "platforms";

// How many rows of a group show before "Show more" (a search shows every match).
const TOP = 3;

export function ExtensionsView({ scope = "extensions" }: { scope?: ExtensionsScope }) {
  const store = useExtensions();
  const { data, error, entries, canManage, busy, reload } = store;
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => {
    const out = new Map<string, Ext[]>();
    for (const e of entries) {
      if (isPlatformEntry(e) !== (scope === "platforms")) continue;
      if (!matchesText(e, filter)) continue;
      const key = scope === "platforms" ? "Platforms" : platformGroup(e);
      out.set(key, [...(out.get(key) ?? []), e]);
    }
    for (const list of out.values()) {
      list.sort((a, b) => Number(b.installed) - Number(a.installed) || a.name.localeCompare(b.name));
    }
    return [...out.entries()].sort(([a], [b]) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b));
  }, [entries, filter, scope]);

  if (error) return <Notice tone="danger">{error}</Notice>;
  if (!data) return <p className={cn("text-sm", kit.muted)}>Reading extensions…</p>;

  return (
    <div className="flex flex-col gap-4">
      <ReadOnlyNotice store={store} />
      {data.requires_error && <Notice tone="danger">{data.requires_error}</Notice>}
      {data.warning && <Notice tone="warning">{data.warning}</Notice>}
      <SearchInput value={filter} onChange={setFilter} label={scope === "platforms" ? "Search platforms" : "Search extensions"} />
      {/* the system checks and the disk are read from the launcher: the control port only */}
      {scope === "platforms" && canManage && <SystemChecks filter={filter} />}
      {scope === "platforms" && canManage && <PlatformRows installing={!!busy} onChanged={reload} filter={filter} />}
      {groups.length === 0 && (filter.trim() || scope === "extensions") && (
        <p className={cn("text-sm", kit.muted)} data-testid="no-extensions">
          {filter.trim() ? `No ${scope === "platforms" ? "platform" : "extension"} matches "${filter.trim()}".` : "No extensions are listed."}
        </p>
      )}
      {groups.map(([group, list]) => {
        // The Installed page shows the top few of each platform; a search, or Show more, shows the rest.
        const trimmed = scope === "extensions" && !filter.trim() && !expanded[group] && list.length > TOP;
        const shown = trimmed ? list.slice(0, TOP) : list;
        return (
          <Section
            key={group}
            data-testid={`group-${group}`}
            title={group}
            count={scope === "extensions" ? `${list.filter((x) => x.installed || x.builtin).length} installed of ${list.length}` : undefined}
            actions={
              group === "ONNX" ? (
                <Link className={cn("text-xs", kit.link)} to="/onnx-search">
                  Find more in the ONNX searcher
                </Link>
              ) : undefined
            }
          >
            {shown.map((e) => (
              <Card key={e.package_name} className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className={cn("flex flex-wrap items-center gap-2 font-medium", kit.ink)}>
                    {e.name}
                    <Badge tone={statusOf(e).tone}>{statusOf(e).label}</Badge>
                    {e.proxy === "native" && <Badge>own venv</Badge>}
                    {e.validation === "unvalidated" && (
                      <Badge tone="warning" title="Installs and starts; no audio checked">
                        unvalidated
                      </Badge>
                    )}
                  </div>
                  <p className={kit.prose}>{e.description}</p>
                  {e.requires.length > 0 && !e.builtin && !e.onnx_model && (
                    <p className={cn("text-xs", kit.muted)}>
                      Requires: {e.requirements_state.map(requirementText).join(", ")}
                      {blocker(e) && (
                        <>
                          {" · "}
                          <Link className={kit.link} to="/tools/platforms">
                            Platforms
                          </Link>
                        </>
                      )}
                    </p>
                  )}
                  <AudioCppBuildPicker entry={e} store={store} />
                  <p className={cn("text-xs", kit.muted)}>
                    {e.package_name}
                    {e.website && (
                      <>
                        {" · "}
                        <a className={kit.link} href={e.website} target="_blank" rel="noreferrer">
                          website
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <ExtensionActions entry={e} store={store} />
              </Card>
            ))}
            {scope === "extensions" && !filter.trim() && list.length > TOP && (
              <Button className="self-start" onClick={() => setExpanded((x) => ({ ...x, [group]: !x[group] }))} data-testid={`more-${group}`}>
                {trimmed ? `Show ${list.length - TOP} more` : "Show fewer"}
              </Button>
            )}
          </Section>
        );
      })}
      {scope === "extensions" && data.platform_ready && (
        <p className={cn("text-xs", kit.muted)}>
          Extensions that run in-process install into <strong>{data.platform}</strong>. Engines with their own venv, ONNX and audio.cpp models do not use
          it.
        </p>
      )}
      <OperationDialog store={store} />
    </div>
  );
}
