import { ArrowRightIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, Notice, buttonClass, kit, type Tone } from "../../components/kit";
import type { ManifestState, ModuleStatus } from "../../ext-host/registry";
import { cn } from "../../lib/utils";
import type { AddOnModule } from "../launcher/extensions/extras";

/** What became of an installed add-on in this page, as its badge says it (Only Installed says the same). */
export const stateOf = (a: AddOnModule, m: ModuleStatus | undefined, manifest: ManifestState): { tone: Tone; label: string } => {
  if (a.problem) return { tone: "danger", label: "Not served" };
  switch (m?.state) {
    case "loaded":
      return { tone: "success", label: "Loaded" };
    case "loading":
      return { tone: "info", label: "Loading" };
    case "failed":
      return { tone: "danger", label: "Failed to load" };
    case "incompatible":
      return { tone: "warning", label: "Incompatible" };
  }
  // the control port does not load add-ons at all; elsewhere a new one is loaded by the next reload
  return manifest === "blocked" ? { tone: "neutral", label: "Not loaded here" } : { tone: "warning", label: "Not loaded yet" };
};

/** One installed add-on module: its state, the pages it brought, and Remove. What only helps with a problem is under Details. */
export function AddOnCard({
  addOn: a,
  module: m,
  manifest,
  pages,
  disabled,
  why,
  onRemove,
}: {
  addOn: AddOnModule;
  module?: ModuleStatus;
  manifest: ManifestState;
  pages: { path: string; title: string }[];
  disabled: boolean;
  /** Why Remove is off on this port; "" while it works. */
  why: string;
  onRemove: () => void;
}) {
  const { tone, label } = stateOf(a, m, manifest);
  return (
    <Card stripe={tone} className="flex flex-col gap-2" data-testid={`addon-${a.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={cn("text-base font-semibold", kit.ink)}>{a.name}</h3>
        <Badge tone={tone} data-testid={`addon-state-${a.id}`}>
          {label}
        </Badge>
        <Button variant="danger" className="ml-auto" disabled={disabled} title={why || undefined} onClick={onRemove} data-testid={`addon-remove-${a.id}`}>
          Remove
        </Button>
      </div>
      {a.problem && (
        <Notice tone="danger" className="px-2.5 py-1.5">
          {a.problem}
        </Notice>
      )}
      {m?.message && (
        <Notice tone={tone === "danger" ? "danger" : "warning"} className="px-2.5 py-1.5">
          {m.message}
        </Notice>
      )}
      {pages.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {pages.map((p) => (
            <Link key={p.path} to={p.path.replace(/\/\*$/, "")} className={buttonClass("primary")} title={p.path}>
              Open {p.title}
              <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}
      <details className="text-xs">
        <summary className={cn("w-fit cursor-pointer select-none rounded", kit.muted, kit.focus)}>Details</summary>
        <dl className={cn("mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1", kit.muted)}>
          <dt>ID</dt>
          <dd>
            <code className={kit.code}>{a.id}</code>
          </dd>
          <dt>Folder</dt>
          <dd>
            <code className={cn(kit.code, "break-all")}>{a.dir}</code>
          </dd>
          <dt>Host API</dt>
          <dd>{a.host_api}</dd>
          <dt>Built for</dt>
          <dd>{a.build || "unknown"}</dd>
          {pages.length > 0 && (
            <>
              <dt>Pages</dt>
              <dd className="flex flex-wrap gap-1">
                {pages.map((p) => (
                  <code key={p.path} className={kit.code}>
                    {p.path}
                  </code>
                ))}
              </dd>
            </>
          )}
        </dl>
      </details>
    </Card>
  );
}
