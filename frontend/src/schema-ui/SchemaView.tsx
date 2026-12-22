import React from "react";
import { RunStatus } from "../components/RunStatus";
import { NodeView } from "./NodeRenderer";
import { checkPageJson, type Diagnostic, type Page } from "./contract";
import { HOST_CAPABILITIES, type PageOptions } from "./host";
import { RuntimeContext, useEnginePageRuntime, useRuntime } from "./runtime";

/** Loads one `<Data>` source when the page opens and whenever a field it depends on changes. */
function DataLoader({ id }: { id: string }) {
  const rt = useRuntime();
  const deps = rt?.page.data?.[id]?.deps ?? [];
  const key = JSON.stringify(deps.map((d) => rt?.state?.[d] ?? null));
  const load = React.useRef<() => void>(() => {});
  load.current = () => void rt?.loadData(id);
  React.useEffect(() => load.current(), [id, key]);
  return null;
}

function PageRoot({ page, options }: { page: Page; options: PageOptions }) {
  const runtime = useEnginePageRuntime(page, options);
  return (
    <RuntimeContext.Provider value={runtime}>
      <div className="flex w-full flex-col gap-4 p-4" data-testid="engine-page">
        {Object.keys(page.data ?? {}).map((id) => (
          <DataLoader key={id} id={id} />
        ))}
        {runtime.error ? (
          <div role="alert" className="rounded border border-destructive p-2 text-sm text-destructive">
            {runtime.error}
          </div>
        ) : null}
        <NodeView node={page.root} />
        {/* a page's buttons call actions on their own, so the page says it here, for all of them: a floating card */}
        <RunStatus busy={runtime.busy} gradio className="fixed bottom-3 right-3 z-30 w-72 max-w-[calc(100vw-1.5rem)] rounded-md border bg-background/95 p-2 shadow-lg" />
      </div>
    </RuntimeContext.Provider>
  );
}

const Problems = ({ diagnostics }: { diagnostics: Diagnostic[] }) => (
  <div role="alert" className="flex flex-col gap-2 rounded border border-destructive p-3 text-sm" data-testid="page-rejected">
    <p className="font-medium text-destructive">This page did not pass the check, so nothing of it is drawn.</p>
    <ul className="list-disc pl-5 text-xs">
      {diagnostics
        .filter((d) => d.level === "error")
        .slice(0, 20)
        .map((d, i) => (
          <li key={i}>
            {d.path ? <code>{d.path}</code> : null} {d.message}
          </li>
        ))}
    </ul>
  </div>
);

/**
 * Draws a page that arrived as JSON. It is checked first, with the same code the compiler uses and against this
 * host's capability list; a page that fails is not drawn at all. `options` must be a stable object.
 */
export function SchemaView({ json, options }: { json: unknown; options: PageOptions }) {
  const result = React.useMemo(() => checkPageJson(json, { hostCapabilities: HOST_CAPABILITIES, trust: options.trust ?? "untrusted" }), [json, options.trust]);
  if (!result.ok || !result.page) return <Problems diagnostics={result.diagnostics} />;
  return <PageRoot page={result.page} options={options} />;
}

