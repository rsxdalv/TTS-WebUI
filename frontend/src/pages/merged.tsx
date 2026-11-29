import React from "react";
import { Link } from "react-router-dom";
import { Template } from "../components/Template";
import { useGradioTabs } from "../functions/gradioTabs";
import { useInstalledEngines } from "../functions/engineState";
import { mergedGroups } from "../functions/merged";

/**
 * /merged: the models of the original UI and the engines of the catalog in one
 * list (an intermediate step towards /folded). A model that an engine runs is one
 * line that opens the React page, with a link to the engine page; an engine that
 * no model page has opens its engine page.
 */
const Merged = () => {
  const tabs = useGradioTabs();
  const installed = useInstalledEngines();
  const groups = React.useMemo(() => mergedGroups(tabs), [tabs]);
  const stateOf = (pkg?: string) => (pkg && installed && pkg in installed ? installed[pkg] : null);

  return (
    <Template title="Merged">
      <div className="flex w-full max-w-3xl flex-col gap-6 p-4">
        <header className="flex flex-col gap-1">
          <h1 className="text-xl font-bold">Merged</h1>
          <p className="text-sm text-muted-foreground">
            The models and the engines in one list. A model that has a page opens it; the engine behind it is one
            link away. Engines without a model page open their engine page.
          </p>
        </header>
        {groups.map((g) => (
          <section key={g.id} id={g.id} className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">{g.title}</h2>
            <ul className="flex flex-col gap-2">
              {g.entries.map((e) => {
                const state = stateOf(e.pkg);
                return (
                  <li key={e.href + e.title} className="flex flex-col gap-0.5 rounded-md border p-3">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <Link to={e.href} className="font-medium underline-offset-2 hover:underline">
                        {e.title}
                      </Link>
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
                        <Link to={e.engineHref} className="ml-auto text-xs underline-offset-2 hover:underline">
                          Engine page
                        </Link>
                      )}
                    </div>
                    {e.description && <span className="text-sm text-muted-foreground">{e.description}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Template>
  );
};

export default Merged;
