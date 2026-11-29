import React from "react";
import { Template } from "../../components/Template";
import { HOST_API, HOST_BUILD } from "../../ext-host/registry";
import { useExtState } from "../../ext-host/registry";

/** /tools/add-ons: the add-on modules the app found, and what became of each. */
const AddOnsPage = () => {
  const { modules, pages } = useExtState();
  return (
    <Template title="Add-ons">
      <div className="flex w-full max-w-3xl flex-col gap-4 p-4">
        <h1 className="text-xl font-bold">Add-ons</h1>
        <p className="text-sm text-muted-foreground">
          Add-on modules are trusted code built against one build of this app (host API {HOST_API}, build{" "}
          <code>{HOST_BUILD}</code>). They run with the app's own privileges.
        </p>
        {modules.length === 0 ? (
          <p data-testid="no-addons">No add-ons are installed.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {modules.map((m) => (
              <li key={m.id} className="rounded-md border p-3" data-testid={`addon-${m.id}`}>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{m.name}</span>
                  <span className="text-xs text-muted-foreground">{m.id}</span>
                  <span className="ml-auto text-sm" data-testid={`addon-state-${m.id}`}>
                    {m.state}
                  </span>
                </div>
                {m.message && <p className="text-sm text-muted-foreground">{m.message}</p>}
                <ul className="mt-1 text-sm">
                  {pages
                    .filter((p) => p.owner === m.id)
                    .map((p) => (
                      <li key={p.path}>
                        <a className="underline" href={p.path.replace(/\/\*$/, "")}>
                          {p.title}
                        </a>{" "}
                        <code className="text-xs">{p.path}</code>
                      </li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Template>
  );
};

export default AddOnsPage;
