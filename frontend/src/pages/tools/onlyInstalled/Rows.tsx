// One line per installed thing: what it is, then its actions.
import React from "react";
import { Link } from "react-router-dom";
import type { InstalledPage } from "../../../ext-pages/manage";
import { Badge, Button, Card, buttonClass, kit, type Tone } from "../../../components/kit";
import { cn } from "../../../lib/utils";
import { ExtensionActions, isPlatformEntry, platformGroup, type AddOnModule, type Ext, type ExtensionsStore } from "../../launcher/extensions";

function Row({ id, stripe, name, badges, detail, problem, children }: {
  id: string;
  stripe: Tone;
  name: string;
  badges?: React.ReactNode;
  detail?: React.ReactNode;
  problem?: string;
  children: React.ReactNode;
}) {
  return (
    <Card stripe={stripe} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2" data-testid={`installed-${id}`}>
      <div className="flex min-w-48 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("font-medium", kit.ink)}>{name}</span>
          {badges}
        </div>
        {detail && <p className={cn("truncate text-xs", kit.muted)} title={typeof detail === "string" ? detail : undefined}>{detail}</p>}
        {problem && <p className="text-xs text-red-700 dark:text-red-300">{problem}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">{children}</div>
    </Card>
  );
}

const PLATFORM_TONE: Record<string, Tone> = { ONNX: "accent", "audio.cpp": "info" };

export function ExtensionRow({ entry: e, store }: { entry: Ext; store: ExtensionsStore }) {
  const platform = isPlatformEntry(e) || e.kind === "decorator" ? "" : platformGroup(e);
  return (
    <Row
      id={e.package_name}
      stripe={e.disabled ? "warning" : e.builtin ? "info" : "success"}
      name={e.name}
      detail={e.description}
      badges={
        <>
          {platform && !e.builtin && <Badge tone={PLATFORM_TONE[platform] ?? "neutral"}>{platform}</Badge>}
          {e.builtin && <Badge tone="info">Built-in</Badge>}
          {e.disabled && <Badge tone="warning">Disabled</Badge>}
        </>
      }
    >
      <ExtensionActions entry={e} store={store} />
    </Row>
  );
}

const lockedWhy = (locked: boolean) => (locked ? "Done on the control port" : undefined);

export function AddOnRow({ addOn: a, state, links, locked, busy, onRemove }: {
  addOn: AddOnModule;
  /** What became of it in this page: "loaded", "not loaded here", ... */
  state: string;
  links: { href: string; title: string }[];
  locked: boolean;
  busy: boolean;
  onRemove: () => void;
}) {
  return (
    <Row
      id={`addon-${a.id}`}
      stripe={a.problem ? "danger" : "success"}
      name={a.name}
      detail={`${a.id} · in ${a.dir}`}
      problem={a.problem}
      badges={<Badge tone={a.problem ? "danger" : state === "loaded" ? "success" : "neutral"}>{a.problem ? "Not served" : state}</Badge>}
    >
      {links.map((l) => (
        <Link key={l.href} className={buttonClass("secondary")} to={l.href}>
          {links.length === 1 ? "Open" : `Open ${l.title}`}
        </Link>
      ))}
      <Button variant="danger" disabled={locked || busy} title={lockedWhy(locked)} onClick={onRemove}>
        Remove
      </Button>
    </Row>
  );
}

export function PageRow({ page: p, openable, locked, busy, onRemove }: {
  page: InstalledPage;
  /** This port runs the page. */
  openable: boolean;
  locked: boolean;
  busy: boolean;
  onRemove: () => void;
}) {
  const name = p.name ?? p.id;
  return (
    <Row
      id={`page-${p.id}`}
      stripe={p.problem ? "danger" : "success"}
      name={name}
      detail={p.bundled ? `Comes with ${p.pkg ?? "its extension"}, and is removed with it` : `${p.id} · in ${p.dir}`}
      problem={p.problem}
      badges={p.problem ? <Badge tone="danger">Not served</Badge> : undefined}
    >
      {openable && (
        <Link className={buttonClass("secondary")} to={`/react/ext-page/${encodeURIComponent(p.id)}`}>
          Open
        </Link>
      )}
      {!p.bundled && (
        <Button variant="danger" disabled={locked || busy} title={lockedWhy(locked)} onClick={onRemove}>
          Remove
        </Button>
      )}
    </Row>
  );
}
