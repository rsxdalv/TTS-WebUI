import React from "react";
import { Link, useParams } from "react-router-dom";
import { Template } from "../components/Template";
import { SchemaView } from "../schema-ui/SchemaView";
import { listProblem, loadExtPages, type ExtPagesResult } from "./load";
import { describeApproval } from "./prepare";

/** The installed extension pages, read when the page opens, and whether the list could be read. `null` while it loads. */
export function useExtPages(): ExtPagesResult | null {
  const [records, setRecords] = React.useState<ExtPagesResult | null>(null);
  React.useEffect(() => {
    let live = true;
    loadExtPages().then((r) => live && setRecords(r));
    return () => {
      live = false;
    };
  }, []);
  return records;
}

const Reasons = ({ title, reasons }: { title: string; reasons: string[] }) => (
  <div role="alert" className="flex flex-col gap-2 rounded border border-destructive p-3 text-sm" data-testid="ext-page-refused">
    <p className="font-medium text-destructive">{title}</p>
    <ul className="list-disc pl-5 text-xs">
      {reasons.map((r, i) => (
        <li key={i}>{r}</li>
      ))}
    </ul>
  </div>
);

/** /react/ext-page/:id draws one page an extension brought, in the app's usual frame. */
export default function ExtPage() {
  const id = useParams().id ?? "";
  const result = useExtPages();
  const problem = result ? listProblem(result) : "";
  const rec = result?.pages.find((r) => r.entry.id === id);
  return (
    <Template title={rec?.entry.name ?? rec?.page?.title ?? id}>
      <div className="flex w-full flex-col gap-3">
        {!result ? (
          <div className="p-4 text-muted-foreground">Loading…</div>
        ) : problem ? (
          <div className="p-4 text-sm" data-testid="ext-pages-unavailable">
            {problem}
          </div>
        ) : !rec ? (
          <div className="p-4">
            There is no extension page "{id}". <Link to="/tools/extension-pages" className="underline">Extension pages</Link>
          </div>
        ) : rec.status !== "ok" || !rec.page || !rec.options ? (
          <div className="p-4">
            <Reasons title={rec.status === "failed" ? "This page could not be read." : "This page was not drawn."} reasons={rec.reasons} />
          </div>
        ) : (
          <SchemaView json={rec.page} options={rec.options} />
        )}
        {rec ? (
          <details className="mx-4 text-xs text-muted-foreground">
            <summary className="cursor-pointer">What this page is allowed to do</summary>
            <ul className="mt-1 list-disc pl-5">
              {describeApproval(rec.entry, rec.page).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </Template>
  );
}
