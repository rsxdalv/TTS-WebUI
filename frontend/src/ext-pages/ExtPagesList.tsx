import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { useExtPages } from "./ExtPage";
import { listProblem } from "./load";
import { describeApproval } from "./prepare";

/** /tools/extension-pages: the pages extensions brought, whether each one passed, and what each is allowed to do. */
export default function ExtPagesList() {
  const result = useExtPages();
  const records = result?.pages ?? null;
  const problem = result ? listProblem(result) : "";
  return (
    <Template title="Extension pages">
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">Extension pages</h1>
        <p className="text-sm text-muted-foreground">
          Pages that extensions bring. Each is data this app checks and draws; its code, if it has any, runs in a sandbox with no network. A page
          can do only what its record says, which was approved when it was installed.
        </p>
        {!records ? <p className="text-muted-foreground">Loading…</p> : null}
        {problem ? (
          <p className="rounded-md border p-3 text-sm" data-testid="ext-pages-unavailable">
            {problem}
          </p>
        ) : null}
        {records && !problem && !records.length ? <p className="text-sm">None installed.</p> : null}
        {records?.map((r) => (
          <div key={r.entry.id} className="flex flex-col gap-2 rounded-md border p-3" data-testid={`ext-page-${r.entry.id}`}>
            <div className="flex flex-wrap items-baseline gap-3">
              {r.status === "ok" ? (
                <Link to={`/react/ext-page/${encodeURIComponent(r.entry.id)}`} className="font-medium underline-offset-2 hover:underline">
                  {r.entry.name ?? r.page?.title ?? r.entry.id}
                </Link>
              ) : (
                <span className="font-medium">{r.entry.name ?? r.entry.id}</span>
              )}
              <code className="text-xs text-muted-foreground">{r.entry.id}</code>
              <span className={r.status === "ok" ? "text-xs text-primary" : "text-xs text-destructive"}>{r.status === "ok" ? "ready" : r.status}</span>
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
        ))}
      </div>
    </Template>
  );
}
