import React from "react";
import { DEFAULT_SERVER } from "../onnx/search/api";
import { useCatalogServer } from "../onnx/search/catalogServer";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Field, useReportDirty } from "./SettingsForm";

/** Which catalog server the ONNX model search asks. Remembered in this browser. */
export const OnnxCatalogSettings = () => {
  const [server, setServer] = useCatalogServer();
  const shown = server === DEFAULT_SERVER ? "" : server;
  const [draft, setDraft] = React.useState(shown);
  React.useEffect(() => setDraft(shown), [shown]);
  const dirty = draft.trim().replace(/\/+$/, "") !== shown;
  useReportDirty(dirty);

  return (
    <form
      className="flex w-full max-w-2xl flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setServer(draft);
        setDraft(draft.trim().replace(/\/+$/, ""));
      }}
    >
      <div>
        <h2 className="text-lg font-semibold">ONNX catalog</h2>
        <p className="text-sm text-muted-foreground">
          Where the ONNX model search gets its list from. Leave this empty unless you run a catalog server of your own.
        </p>
      </div>
      <Field
        id="onnx-catalog-server"
        label="Catalog server address"
        hint={
          <>
            Empty uses this app's own (<code>{DEFAULT_SERVER}</code>). For a standalone onnx-models server, enter its
            address. Remembered in this browser.
          </>
        }
      >
        <Input
          id="onnx-catalog-server"
          value={draft}
          placeholder={DEFAULT_SERVER}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!dirty}>
          Save
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!shown && !draft} onClick={() => { setServer(""); setDraft(""); }}>
          Use this app's own
        </Button>
      </div>
    </form>
  );
};
