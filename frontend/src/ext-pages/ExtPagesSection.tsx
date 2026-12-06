import React from "react";
import { Link } from "react-router-dom";
import { PrivilegeNotice } from "../components/PrivilegeNotice";
import { usePrivileges } from "../functions/privileges";
import { useExtPages } from "./ExtPage";
import { ExtPagesManager } from "./ExtPagesManager";
import { listProblem, type ExtPageRecord } from "./load";
import { describeApproval } from "./prepare";

/** One page an extension brought: whether it passed, and what it is allowed to do. */
function RecordCard({ r }: { r: ExtPageRecord }) {
  return (
    <div
      className="flex flex-col gap-2 rounded-md border p-3"
      data-testid={`ext-page-${r.entry.id}`}
    >
      <div className="flex flex-wrap items-baseline gap-3">
        {r.status === "ok" ? (
          <Link
            to={`/react/ext-page/${encodeURIComponent(r.entry.id)}`}
            className="font-medium underline-offset-2 hover:underline"
          >
            {r.entry.name ?? r.page?.title ?? r.entry.id}
          </Link>
        ) : (
          <span className="font-medium">{r.entry.name ?? r.entry.id}</span>
        )}
        <code className="text-xs text-muted-foreground">{r.entry.id}</code>
        <span
          className={
            r.status === "ok"
              ? "text-xs text-primary"
              : "text-xs text-destructive"
          }
        >
          {r.status === "ok" ? "ready" : r.status}
        </span>
      </div>
      {r.reasons.length ? (
        <ul className="list-disc pl-5 text-xs text-destructive">
          {r.reasons.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : null}
      {r.notes.length ? (
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {r.notes.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : null}
      <ul className="list-disc pl-5 text-xs text-muted-foreground">
        {describeApproval(r.entry, r.page).map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The extension pages part of Add-ons (on the Installed page): the pages extensions brought, what each is allowed to do, and (where the
 * app allows installing) a way to install or remove one. Where installing works the list is the manager's, which has the
 * Remove buttons; elsewhere it is the read-only list of what this port runs.
 */
export function ExtPagesSection() {
  const result = useExtPages();
  const privileges = usePrivileges();
  const records = result?.pages ?? null;
  const problem = result ? listProblem(result) : "";
  const canManage = privileges?.allowed === true;
  return (
    <section className="flex flex-col gap-3" data-testid="ext-pages-section">
      <h2 className="text-lg font-semibold">Extension pages</h2>
      <p className="text-sm text-muted-foreground">
        Pages that extensions bring. Each is data this app checks and draws; its
        code, if it has any, runs in a sandbox with no network, and the page can
        do only what its record says, which was approved when it was installed.
      </p>
      {canManage ? (
        <>
          {result?.state === "blocked" ? (
            <p className="text-xs text-muted-foreground">
              This is the control port: it installs and removes pages and does
              not run them. Open the app on its normal port to use them.
            </p>
          ) : null}
          <ExtPagesManager records={records} />
        </>
      ) : (
        <>
          <PrivilegeNotice
            privileges={privileges}
            what="Installing extension pages"
          />
          {!records ? <p className="text-muted-foreground">Loading…</p> : null}
          {problem ? (
            <p
              className="rounded-md border p-3 text-sm"
              data-testid="ext-pages-unavailable"
            >
              {problem}
            </p>
          ) : null}
          {records && !problem && !records.length ? (
            <p className="text-sm">None installed.</p>
          ) : null}
          {records?.map((r) => (
            <RecordCard key={r.entry.id} r={r} />
          ))}
        </>
      )}
    </section>
  );
}
