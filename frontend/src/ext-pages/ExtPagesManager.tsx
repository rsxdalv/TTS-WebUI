import React from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { errorText, goGetJson, goSendJson } from "../functions/goData";
import { describeApproval } from "./describe";
import { entryFromInstalled, judgePreview, type InstalledPage, type PreviewAnswer, type Verdict } from "./manage";

const BASE = "/api/go-data/ext-pages";

/**
 * The Extension Installer's part for extension pages (the control port: it installs and removes them and does not run
 * them). Installing takes two steps so that what the user reads is what is written: "Check" reads the folder and shows
 * what the page will be able to do; "Install" sends back the digest of exactly those files.
 */
export function ExtPagesManager() {
  const [installed, setInstalled] = React.useState<InstalledPage[] | null>(null);
  const [listError, setListError] = React.useState("");
  const [dir, setDir] = React.useState("");
  const [verdict, setVerdict] = React.useState<Verdict | null>(null);
  const [checkedDir, setCheckedDir] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [error, setError] = React.useState("");
  const [confirming, setConfirming] = React.useState("");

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
      setVerdict(null);
      const pv = await goSendJson<PreviewAnswer>("POST", `${BASE}/preview`, { dir: dir.trim() });
      setCheckedDir(dir.trim());
      setVerdict(judgePreview(pv));
    });

  const install = () =>
    run(async () => {
      if (!verdict?.digest) return;
      const out = await goSendJson<{ installed: InstalledPage }>("POST", `${BASE}/install`, { dir: checkedDir, digest: verdict.digest });
      setMessage(`Installed ${out.installed.name ?? out.installed.id}. On the normal port it is in the sidebar under ${out.installed.nav?.group || "Tools"}, tagged "Extension", and listed under Tools > Extension pages.`);
      setVerdict(null);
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

  return (
    <section className="flex flex-col gap-3 rounded-md border p-4" data-testid="ext-pages-manager">
      <h2 className="text-lg font-semibold">Extension pages</h2>
      <p className="text-sm text-muted-foreground">
        Pages that extensions bring: data this app checks and draws, with code (if any) in a sandbox that has no network. A page can do only what is shown
        here when you install it. They are used on the normal port, not on this one.
      </p>

      {installed && !installed.length ? <p className="text-sm">None installed.</p> : null}
      {listError ? <p className="text-sm text-destructive">The list could not be read: {listError}</p> : null}
      {installed?.map((p) => (
        <div key={p.id} className="flex flex-col gap-1 rounded border p-2" data-testid={`installed-page-${p.id}`}>
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="font-medium">{p.name ?? p.id}</span>
            <code className="text-xs text-muted-foreground">{p.id}</code>
            {p.problem ? <span className="text-xs text-destructive">not served</span> : <span className="text-xs text-primary">ready</span>}
            <span className="ml-auto flex items-center gap-2">
              {confirming === p.id ? (
                <>
                  <span className="text-xs">Remove it and its files?</span>
                  <Button size="sm" variant="destructive" disabled={busy} onClick={() => remove(p.id)}>
                    Remove
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming("")}>
                    Keep
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(p.id)}>
                  Remove…
                </Button>
              )}
            </span>
          </div>
          {p.problem ? <p className="text-xs text-destructive">{p.problem}</p> : null}
          <ul className="list-disc pl-5 text-xs text-muted-foreground">
            {describeApproval(entryFromInstalled(p)).map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      ))}

      <div className="flex flex-col gap-2 border-t pt-3">
        <label htmlFor="ext-page-dir" className="text-sm font-medium">
          Install from a folder on this computer
        </label>
        <p className="text-xs text-muted-foreground">
          The folder of a built page: <code>page.json</code>, <code>extension.json</code> (the record) and, if it has code, <code>logic.js</code>.
        </p>
        <div className="flex gap-2">
          <Input
            id="ext-page-dir"
            value={dir}
            placeholder="C:\path\to\the\built\page"
            onChange={(e) => {
              setDir(e.target.value);
              setVerdict(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && dir.trim() && !busy && check()}
          />
          <Button variant="secondary" disabled={busy || !dir.trim()} onClick={check}>
            Check
          </Button>
        </div>

        {verdict ? (
          <div className="flex flex-col gap-2 rounded border p-3" data-testid="ext-page-verdict">
            {verdict.reasons.length ? (
              <>
                <p className="text-sm font-medium text-destructive">This folder cannot be installed.</p>
                <ul className="list-disc pl-5 text-xs text-destructive">
                  {verdict.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {verdict.lines.length ? (
              <>
                <p className="text-sm font-medium">
                  {verdict.canInstall
                    ? verdict.title
                      ? `"${verdict.title}" will be able to:`
                      : "This page will be able to:"
                    : "The folder asks for the following (none of it is allowed):"}
                </p>
                <ul className="list-disc pl-5 text-xs">
                  {verdict.lines.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {verdict.notes.length ? (
              <ul className="list-disc pl-5 text-xs text-muted-foreground">
                {verdict.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            ) : null}
            {verdict.canInstall ? (
              <div className="flex items-center gap-3">
                <Button disabled={busy} onClick={install}>
                  Install with these permissions
                </Button>
                <span className="text-xs text-muted-foreground">Only what is listed above is ever allowed to this page.</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {message ? (
        <p className="text-sm text-primary" role="status">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
