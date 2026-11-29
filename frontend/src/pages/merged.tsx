import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { useGradioTabs } from "../functions/gradioTabs";
import { useInstalledEngines } from "../functions/engineState";
import { mergedGroups, splitInstalled, type MergedEntry } from "../functions/merged";

/**
 * /merged: the models of the original UI and the engines of the catalog in one
 * list (an intermediate step towards /folded). A model that an engine runs is one
 * line with two links, the React page ("on Vite") and the engine page ("on
 * Gradio"); an engine that no model page has opens its engine page. Each group shows what is installed
 * and, behind "More…", the rest.
 */
const Merged = () => {
  const tabs = useGradioTabs();
  const installed = useInstalledEngines();
  const groups = React.useMemo(() => mergedGroups(tabs), [tabs]);
  const stateOf = (pkg?: string) => (pkg && installed && pkg in installed ? installed[pkg] : null);

  const row = (e: MergedEntry) => {
    const state = stateOf(e.pkg);
    return (
      <li key={e.href + e.title} className="flex flex-col gap-0.5 rounded-md border p-3">
        <div className="flex flex-wrap items-baseline gap-2">
          {e.engineHref ? (
            <span className="font-medium">{e.title}</span>
          ) : (
            <Link to={e.href} className="font-medium underline-offset-2 hover:underline">
              {e.title}
            </Link>
          )}
          {state !== null && (
            <span className={`text-xs ${state ? "text-green-600" : "text-muted-foreground"}`}>
              {state ? "installed" : "not installed"}
            </span>
          )}
          {e.tags?.map((t) => (
            <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {t}
            </span>
          ))}
          {e.engineHref && (
            <span className="ml-auto flex gap-3 text-sm">
              <Link to={e.href} className="underline-offset-2 hover:underline">
                {e.title} on Vite
              </Link>
              <Link to={e.engineHref} className="underline-offset-2 hover:underline">
                {e.title} on Gradio
              </Link>
            </span>
          )}
        </div>
        {e.description && <span className="text-sm text-muted-foreground">{e.description}</span>}
      </li>
    );
  };

  return (
    <Template title="Merged">
      <div className="flex w-full max-w-3xl flex-col gap-6 p-4">
        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-bold">Merged</h1>
          <p className="text-sm text-muted-foreground">
            The models and the engines in one list. A model that has a page of its own has two: on Vite (this
            app's page) and on Gradio (the engine's own page). Engines without a model page open their engine page.
          </p>
        </header>
        {groups.map((g) => (
          <section key={g.id} id={g.id} className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">{g.title}</h2>
            {(() => {
              const { here, more } = splitInstalled(g.entries, installed);
              return (
                <>
                  <ul className="flex flex-col gap-2">{here.map(row)}</ul>
                  {more.length > 0 && (
                    <details id={`${g.id}-more`} className="flex flex-col gap-2">
                      <summary className="cursor-pointer text-sm text-muted-foreground">
                        More… ({more.length} not installed)
                      </summary>
                      <ul className="mt-2 flex flex-col gap-2">{more.map(row)}</ul>
                    </details>
                  )}
                </>
              );
            })()}
          </section>
        ))}
      </div>
    </Template>
  );
};

export default Merged;
