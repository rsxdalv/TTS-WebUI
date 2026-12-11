import React from "react";
import { Button, Card, Notice, Section, kit } from "../../components/kit";
import { HOST_API, HOST_BUILD, useExtState } from "../../ext-host/registry";
import { errorText, goSendJson } from "../../functions/goData";
import { controlUrl, usePrivileges, whyNot } from "../../functions/privileges";
import { ExtPagesSection } from "../../ext-pages/ExtPagesSection";
import { cn } from "../../lib/utils";
import { useAddOnModules } from "../launcher/extensions/extras";
import { AddOnCard } from "./AddOnCard";

/** The id of the Add-ons part of the Installed page: /tools/installed#add-ons opens the page there. */
export const ADD_ONS_ID = "add-ons";

/**
 * Add-ons, the last part of the Installed page (/tools/installed#add-ons): what brings pages to the app, in two sections. Add-on modules are trusted code built against one
 * build of the app: what is installed, what became of each in this page, and a way to install a built add-on folder or
 * remove one (both off where the app does not allow it). Extension pages (ExtPagesSection) are sandboxed data pages.
 */
const AddOnsSections = () => {
  const { modules, pages, manifest } = useExtState();
  const privileges = usePrivileges();
  // Installing and removing work on the control port only; until the answer is in the buttons stay as they were.
  const locked = privileges !== null && !privileges.allowed;
  const why = whyNot(privileges, "Installing and removing add-ons");
  const control = locked && privileges.mode === "blocked" ? controlUrl(privileges) : "";
  const { items: installed, error: listError, reload } = useAddOnModules();
  const [dir, setDir] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [error, setError] = React.useState("");
  const canInstall = !busy && !locked && dir.trim() !== "";

  const act = async (what: "install" | "remove", body: object, done: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await goSendJson("POST", `/api/go-data/add-ons/${what}`, body);
      setMessage(done);
      if (what === "install") setDir("");
      await reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id={ADD_ONS_ID} className="flex w-full scroll-mt-4 flex-col gap-3 pt-4" data-testid="add-ons">
      <div className="flex flex-col gap-0.5">
        <h2 className={cn("text-xl font-bold", kit.ink)}>Add-ons</h2>
        <p className={kit.prose}>Extra pages for the app: add-on modules (trusted code) and extension pages (sandboxed).</p>
      </div>

      <Section
        title="Add-on modules"
        count={installed?.length}
        description={
          <>
            Trusted code with the app&apos;s own privileges. This app is host API {HOST_API}, build <code className={kit.code}>{HOST_BUILD}</code>
          </>
        }
        data-testid="addons-section"
      >
        {locked && (
          <Notice tone="warning">
            {control ? (
              <>
                Install and remove on the control port:{" "}
                <a className={kit.link} href={`${control}#${ADD_ONS_ID}`}>
                  open this page there
                </a>
                .
              </>
            ) : (
              why
            )}
          </Notice>
        )}
        {manifest === "blocked" && (
          <Notice tone="info" title="Add-ons don't run on the control port" data-testid="addons-blocked">
            Use them from the app&apos;s normal port.
          </Notice>
        )}
        {message && (
          <Notice tone="success" data-testid="addons-message">
            {message}
          </Notice>
        )}
        {(error || listError) && (
          <Notice tone="danger" data-testid="addons-error">
            {error || listError}
          </Notice>
        )}

        {installed === null ? (
          <p className={cn("text-sm", kit.muted)}>Looking for installed add-ons…</p>
        ) : installed.length === 0 ? (
          <Card className={cn("text-sm", kit.muted)} data-testid="no-addons">
            No add-ons are installed.
          </Card>
        ) : (
          installed.map((a) => (
            <AddOnCard
              key={a.id}
              addOn={a}
              module={modules.find((m) => m.id === a.id)}
              manifest={manifest}
              pages={pages.filter((p) => p.owner === a.id)}
              disabled={busy || locked}
              why={why}
              onRemove={() => act("remove", { id: a.id }, `Removed ${a.id}.`)}
            />
          ))
        )}

        <Card className="mt-1 flex flex-col gap-2 border-2 border-dashed border-sky-600 bg-sky-50 dark:border-sky-700 dark:bg-sky-950">
          <div className="flex flex-col gap-0.5">
            <h3 className={cn("text-sm font-semibold", kit.ink)}>Install a built add-on</h3>
            <p className={cn("text-xs", kit.muted)}>
              The folder <code className={kit.code}>vite build</code> made (it has <code className={kit.code}>addon.build.json</code>). Reload the page afterwards.
            </p>
          </div>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (canInstall) void act("install", { dir: dir.trim() }, "Installed. Reload the page to load it.");
            }}
          >
            <input
              className={cn(kit.field, "min-w-0 flex-1 disabled:cursor-not-allowed disabled:opacity-60")}
              value={dir}
              onChange={(e) => setDir(e.target.value)}
              placeholder="C:\path\to\my-addon\dist"
              aria-label="Folder of a built add-on"
              disabled={locked}
              title={why || undefined}
              data-testid="addon-dir"
            />
            <Button type="submit" variant="primary" disabled={!canInstall} title={why || undefined} data-testid="addon-install">
              Install
            </Button>
          </form>
        </Card>
      </Section>

      <ExtPagesSection />
    </div>
  );
};

export default AddOnsSections;
