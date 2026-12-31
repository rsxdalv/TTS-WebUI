import React from "react";
import { Template } from "../../components/Template";
import { Notice, SearchInput, Section, kit } from "../../components/kit";
import { cn } from "../../lib/utils";
import { ExtensionRow } from "../launcher/ExtensionsView";
import { OperationDialog, PYTHON_PLATFORM, ReadOnlyNotice, isPythonEngine, matchesText, useExtensions } from "../launcher/extensions";

/**
 * /python: the engines that run in their own Python environment. Python itself (the uv platform) is at the top, then the
 * installed engines and the ones that can be installed, each with the buttons the catalog has. Installing an engine
 * installs Python first when it is missing.
 */
const EnginesPage = () => {
  const store = useExtensions();
  const { data, error, entries } = store;
  const [filter, setFilter] = React.useState("");

  const python = entries.find((e) => e.package_name === PYTHON_PLATFORM);
  const engines = entries.filter(isPythonEngine).sort((a, b) => a.name.localeCompare(b.name));
  const found = engines.filter((e) => matchesText(e, filter));
  const installed = found.filter((e) => e.installed);
  const available = found.filter((e) => !e.installed);
  const searching = !!filter.trim();

  return (
    <Template title="Python engines">
      <div className="flex w-full max-w-6xl flex-col gap-4 p-2">
        <p className={cn("text-sm", kit.muted)}>Engines that run in their own Python environment. Install one here, then open it to start it.</p>
        {error && <Notice tone="danger">{error}</Notice>}
        {!data && !error && <p className={cn("text-sm", kit.muted)}>Reading engines…</p>}
        {data && (
          <>
            <ReadOnlyNotice store={store} />
            {data.requires_error && <Notice tone="danger">{data.requires_error}</Notice>}
            {data.warning && <Notice tone="warning">{data.warning}</Notice>}
            {python && (
              <Section
                data-testid="python-platform"
                title="Python"
                description={python.installed ? "Ready for engines." : "Installed with your first engine, or install it now."}
              >
                <ExtensionRow entry={python} store={store} />
              </Section>
            )}
            <SearchInput value={filter} onChange={setFilter} label="Search engines" />
            <Section data-testid="installed-engines" title="Installed" count={installed.length}>
              {installed.length === 0 && (
                <p className={cn("text-sm", kit.muted)}>{searching ? "No installed engine matches." : "No engine is installed yet. Pick one below."}</p>
              )}
              {installed.map((e) => (
                <ExtensionRow key={e.package_name} entry={e} store={store} />
              ))}
            </Section>
            <Section data-testid="available-engines" title="Available to install" count={available.length}>
              {available.length === 0 && <p className={cn("text-sm", kit.muted)}>{searching ? "No engine matches." : "Every engine is installed."}</p>}
              {available.map((e) => (
                <ExtensionRow key={e.package_name} entry={e} store={store} quiet />
              ))}
            </Section>
          </>
        )}
        <OperationDialog store={store} />
      </div>
    </Template>
  );
};

export default EnginesPage;
