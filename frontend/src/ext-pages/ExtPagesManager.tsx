import React from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, Notice, buttonClass, kit } from "../components/kit";
import { errorText, goGetJson, goSendJson } from "../functions/goData";
import { cn } from "../lib/utils";
import { entryFromInstalled, judgePreview, type InstalledPage, type PreviewAnswer, type Verdict } from "./manage";
import { PermissionList, Permissions } from "./PermissionList";
import { permissionItems } from "./permissions";
import { previewSubject } from "./preview";
import type { ExtPageRecord } from "./load";

const BASE = "/api/go-data/ext-pages";

type Props = {
  /** The pages this port runs, checked; empty on a port that does not run them. */
  records: ExtPageRecord[] | null;
  /** Why installing and removing are off here; "" when they work. */
  lockedWhy: string;
  /** This port installs pages and does not run them (the control port). */
  notRunHere: boolean;
  /** How many pages the list holds, once known. */
  onCount?: (count: number) => void;
};

/**
 * The extension pages: one card per page (state, where it comes from, Open, Remove, what it may do), and installing one
 * from a folder. The list is the same on every port; where installing is not allowed its buttons are disabled.
 * Installing takes two steps so that what the user reads is what is written: "Check" reads the folder and shows what the
 * page will be able to do; "Install" sends back the digest of exactly those files.
 */
export function ExtPagesManager({ records, lockedWhy, notRunHere, onCount }: Props) {
  const [installed, setInstalled] = React.useState<InstalledPage[] | null>(null);
  const [listError, setListError] = React.useState("");
  const [dir, setDir] = React.useState("");
  const [checked, setChecked] = React.useState<{ dir: string; verdict: Verdict; subject: ReturnType<typeof previewSubject> } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [error, setError] = React.useState("");
  const [confirming, setConfirming] = React.useState("");
  const locked = lockedWhy !== "";

  const refresh = React.useCallback(async () => {
    try {
      setInstalled((await goGetJson<{ pages: InstalledPage[] }>(BASE)).pages);
      setListError("");
    } catch (e) {
      setListError(errorText(e));
    }
  }, []);
  React.useEffect(() => {
    refresh();
  }, [refresh]);

  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await what();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const check = () =>
    run(async () => {
      setChecked(null);
      const pv = await goSendJson<PreviewAnswer>("POST", `${BASE}/preview`, { dir: dir.trim() });
      setChecked({ dir: dir.trim(), verdict: judgePreview(pv), subject: previewSubject(pv) });
    });

  const install = () =>
    run(async () => {
      if (!checked?.verdict.digest) return;
      const out = await goSendJson<{ installed: InstalledPage }>("POST", `${BASE}/install`, { dir: checked.dir, digest: checked.verdict.digest });
      setMessage(`Installed ${out.installed.name ?? out.installed.id}. On the normal port it is in the sidebar under ${out.installed.nav?.group || "Tools"}, tagged "Extension", and listed here.`);
      setChecked(null);
      setDir("");
      await refresh();
    });

  const remove = (id: string) =>
    run(async () => {
      await goSendJson("POST", `${BASE}/remove`, { id });
      setConfirming("");
      setMessage(`Removed ${id}.`);
      await refresh();
    });

  // The installed list is the same everywhere; what this port runs adds the check's outcome. If the list cannot be
  // read (over the network, an old server), what this port runs is still shown.
  const ids = [...(installed ?? []).map((p) => p.id), ...(records ?? []).map((r) => r.entry.id)].filter((id, i, all) => all.indexOf(id) === i);
  const loading = installed === null && !listError;
  React.useEffect(() => {
    if (!loading) onCount?.(ids.length);
  }, [loading, ids.length, onCount]);

  return (
    <div className="flex flex-col gap-2" data-testid="ext-pages-manager">
      {listError ? <Notice tone="danger">The list of installed pages could not be read: {listError}</Notice> : null}
      {loading ? <p className={kit.prose}>Loading…</p> : null}
      {!loading && !ids.length ? <p className={kit.prose}>No extension pages are installed.</p> : null}

      {ids.map((id) => {
        const p = installed?.find((x) => x.id === id);
        const r = records?.find((x) => x.entry.id === id);
        const name = p?.name ?? r?.entry.name ?? r?.page?.title ?? id;
        const state = p?.problem ? "not served" : r && r.status !== "ok" ? r.status : "ready";
        const bundled = p?.bundled ?? r?.entry.bundled;
        const pkg = p?.pkg ?? r?.entry.pkg;
        const open = r?.status === "ok" && !p?.problem ? `/react/ext-page/${encodeURIComponent(id)}` : "";
        return (
          <Card key={id} stripe={state === "ready" ? "success" : "danger"} className="flex flex-col gap-2" data-testid={`installed-page-${id}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("font-semibold", kit.ink)}>{name}</span>
                  <Badge tone={state === "ready" ? "success" : "danger"}>{state.charAt(0).toUpperCase() + state.slice(1)}</Badge>
                </div>
                <p className={cn("text-xs", kit.muted)}>
                  {bundled ? `Comes with ${pkg ?? "its extension"}` : "Installed from a folder"} · <code className="font-mono">{id}</code>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {open ? (
                  <Link to={open} className={buttonClass("primary")}>
                    Open
                  </Link>
                ) : notRunHere && state === "ready" ? (
                  <Button variant="primary" disabled title="Pages run on the app's normal port, not here.">
                    Open
                  </Button>
                ) : null}
                {!p || bundled ? null : confirming === id ? (
                  <>
                    <span className={cn("text-xs", kit.ink)}>Remove it and its files?</span>
                    <Button variant="danger" disabled={busy} onClick={() => remove(id)}>
                      Remove
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setConfirming("")}>
                      Keep
                    </Button>
                  </>
                ) : (
                  <Button variant="danger" disabled={busy || locked} title={lockedWhy || undefined} onClick={() => setConfirming(id)}>
                    Remove…
                  </Button>
                )}
              </div>
            </div>
            {p?.problem ? <Notice tone="danger">{p.problem}</Notice> : null}
            {r?.reasons.length ? (
              <Notice tone="danger">
                <ul className="list-disc pl-5 text-xs">
                  {r.reasons.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </Notice>
            ) : null}
            {r?.notes.length ? (
              <ul className={cn("list-disc pl-5 text-xs", kit.muted)}>
                {r.notes.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            ) : null}
            <Permissions entry={r?.entry ?? entryFromInstalled(p!)} page={r?.page} />
          </Card>
        );
      })}

      <Card className="mt-1 flex flex-col gap-2">
        <label htmlFor="ext-page-dir" className={cn("text-sm font-semibold", kit.ink)}>
          Install a page from a folder on this computer
        </label>
        <p className={cn("text-xs", kit.muted)}>
          The folder of a built page: <code className={kit.code}>page.json</code>, <code className={kit.code}>extension.json</code> (the record) and, if
          it has code, <code className={kit.code}>logic.js</code>. Check shows what it will be able to do before anything is installed.
        </p>
        <div className="flex gap-2">
          <input
            id="ext-page-dir"
            className={cn("min-w-0 flex-1 disabled:cursor-not-allowed disabled:opacity-60", kit.field)}
            value={dir}
            placeholder="C:\path\to\the\built\page"
            disabled={locked}
            title={lockedWhy || undefined}
            onChange={(e) => {
              setDir(e.target.value);
              setChecked(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && dir.trim() && !busy && !locked && check()}
          />
          <Button disabled={busy || locked || !dir.trim()} title={lockedWhy || undefined} onClick={check}>
            Check
          </Button>
        </div>

        {checked ? <InstallPrompt verdict={checked.verdict} subject={checked.subject} busy={busy} onInstall={install} /> : null}
      </Card>

      {message ? (
        <Notice tone="success" role="status">
          {message}
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="danger" role="alert">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}

/** What a checked folder asks for, all of it open, and the button that installs exactly that. */
export function InstallPrompt({
  verdict,
  subject,
  busy,
  onInstall,
}: {
  verdict: Verdict;
  subject: ReturnType<typeof previewSubject>;
  busy: boolean;
  onInstall: () => void;
}) {
  return (
    <div className={cn("flex flex-col gap-3 rounded-lg p-3", kit.edge)} data-testid="ext-page-verdict">
      {verdict.reasons.length ? (
        <Notice tone="danger" title="This folder cannot be installed.">
          <ul className="list-disc pl-5 text-xs">
            {verdict.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {subject ? (
        <>
          <p className={cn("text-sm font-semibold", kit.ink)}>
            {verdict.canInstall
              ? verdict.title
                ? `"${verdict.title}" will be able to:`
                : "This page will be able to:"
              : "The folder asks for the following (none of it is allowed):"}
          </p>
          <PermissionList items={permissionItems(subject.entry, subject.page)} />
        </>
      ) : null}
      {verdict.notes.length ? (
        <ul className={cn("list-disc pl-5 text-xs", kit.muted)}>
          {verdict.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      ) : null}
      {verdict.canInstall ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" disabled={busy} onClick={onInstall}>
            Install with these permissions
          </Button>
          <span className={cn("text-xs", kit.muted)}>Only what is listed above is ever allowed to this page.</span>
        </div>
      ) : null}
    </div>
  );
}
