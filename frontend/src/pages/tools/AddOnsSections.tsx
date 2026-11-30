import React from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { HOST_API, HOST_BUILD, useExtState } from "../../ext-host/registry";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { usePrivileges } from "../../functions/privileges";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { ExtPagesSection } from "../../ext-pages/ExtPagesSection";

type Installed = {
  id: string;
  name: string;
  dir: string;
  entry: string;
  host_api: number;
  build: string;
  problem?: string;
};

/** The id of the Add-ons part of the Installed page: /tools/installed#add-ons opens the page there. */
export const ADD_ONS_ID = "add-ons";

/**
 * Add-ons, the last part of the Installed page (/tools/installed#add-ons): what brings pages to the app, in two sections. Add-on modules are trusted code built against one
 * build of the app: what is installed, what became of each in this page, and (where the app allows installing) a way to
 * install a built add-on folder or remove one. Extension pages (ExtPagesSection) are sandboxed data pages.
 */
const AddOnsSections = () => {
  const { modules, pages, manifest } = useExtState();
  const privileges = usePrivileges();
  // Installing and removing work on the control port only; until the answer is in the buttons stay as they were.
  const locked = privileges !== null && !privileges.allowed;
  const [installed, setInstalled] = React.useState<Installed[] | null>(null);
  const [dir, setDir] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [error, setError] = React.useState("");

  const refresh = React.useCallback(async () => {
    try {
      const r = await goGetJson<{ add_ons: Installed[] }>("/api/go-data/add-ons");
      setInstalled(r.add_ons);
    } catch (e) {
      setInstalled([]);
      setError(errorText(e));
    }
  }, []);
  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const act = async (what: "install" | "remove", body: object, done: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await goSendJson("POST", `/api/go-data/add-ons/${what}`, body);
      setMessage(done);
      if (what === "install") setDir("");
      await refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const stateOf = (id: string) => modules.find((m) => m.id === id);

  return (
    <div id={ADD_ONS_ID} className="flex w-full scroll-mt-4 flex-col gap-8 pt-4" data-testid="add-ons">
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-bold">Add-ons</h2>
          <p className="text-sm text-muted-foreground">
            Two kinds of thing bring pages to the app. Add-on modules are trusted code that runs with the app's own privileges; extension pages are data
            the app checks and draws, with any code in a sandbox.
          </p>
        </div>

        <section className="flex flex-col gap-4" data-testid="addons-section">
          <h3 className="text-lg font-semibold">Add-on modules</h3>
          <p className="text-sm text-muted-foreground">
            Trusted code built against one build of this app (host API {HOST_API}, build <code>{HOST_BUILD}</code>).
          </p>
          <PrivilegeNotice privileges={privileges} what="Installing and removing add-ons" />
        {manifest === "blocked" && (
          <p
            className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100"
            data-testid="addons-blocked"
          >
            This is the control port. It installs and removes add-ons but does not load them, because their code would run
            next to the installer. Open the app on its normal port to use them (Server settings can turn this block off).
          </p>
        )}
        {message && <p className="text-sm text-green-700 dark:text-green-400" data-testid="addons-message">{message}</p>}
        {error && <p className="text-sm text-red-600" data-testid="addons-error">{error}</p>}

        {installed === null ? (
          <p className="text-sm text-muted-foreground">Looking for installed add-ons…</p>
        ) : installed.length === 0 ? (
          <p data-testid="no-addons">No add-ons are installed.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {installed.map((a) => {
              const m = stateOf(a.id);
              return (
                <li key={a.id} className="rounded-md border p-3" data-testid={`addon-${a.id}`}>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{a.name}</span>
                    <span className="text-xs text-muted-foreground">{a.id}</span>
                    <span className="ml-auto text-sm" data-testid={`addon-state-${a.id}`}>
                      {a.problem ? "not served" : m ? m.state : manifest === "blocked" ? "not loaded here" : "not loaded yet"}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy || locked}
                      onClick={() => act("remove", { id: a.id }, `Removed ${a.id}.`)}
                      data-testid={`addon-remove-${a.id}`}
                    >
                      Remove
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    host API {a.host_api}, build {a.build || "unknown"}, in <code>{a.dir}</code>
                  </p>
                  {a.problem && <p className="text-sm text-red-600">{a.problem}</p>}
                  {m?.message && <p className="text-sm text-muted-foreground">{m.message}</p>}
                  <ul className="mt-1 text-sm">
                    {pages
                      .filter((p) => p.owner === a.id)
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
              );
            })}
          </ul>
        )}

        <div className="flex flex-col gap-2 rounded-md border p-3">
          <h3 className="font-medium">Install a built add-on</h3>
          <p className="text-sm text-muted-foreground">
            The folder <code>vite build</code> made for the add-on (it has <code>addon.build.json</code>). It is copied
            into the app, so the original can be deleted. Reload the page afterwards to load it.
          </p>
          <div className="flex gap-2">
            <Input
              value={dir}
              onChange={(e) => setDir(e.target.value)}
              placeholder="C:\path\to\my-addon\dist"
              aria-label="Folder of a built add-on"
              data-testid="addon-dir"
            />
            <Button
              disabled={busy || locked || dir.trim() === ""}
              onClick={() => act("install", { dir: dir.trim() }, "Installed. Reload the page to load it.")}
              data-testid="addon-install"
            >
              Install
            </Button>
          </div>
        </div>
        </section>

        <ExtPagesSection />
    </div>
  );
};

export default AddOnsSections;
