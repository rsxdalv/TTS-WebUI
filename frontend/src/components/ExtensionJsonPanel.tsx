import React from "react";
import { Button } from "./ui/button";
import { ExtensionRunDialog } from "./ExtensionRunDialog";
import { errorText, goSendJson } from "../functions/goData";
import { useExtensionRuns } from "../functions/extensionOps";

type Entry = {
  package_name: string;
  name?: string;
  extension_class?: string;
  extension_type?: string;
  proxy?: string;
};

type Parsed = { entries: Entry[]; info: string };
type Added = { status: string; json: string };

/**
 * Extension entries as JSON text, and what can be done with them: check and
 * preview (Check JSON), append the valid entries to extensions.external.json (Add)
 * and install them by name. The same steps as the old Gradio tabs. The page
 * sends only the text; Go parses it again before it writes anything.
 *
 * `previewSignal`: when it changes (and is not 0) the text is parsed and
 * previewed, nothing more. The catalog page uses it for an entry sent by the
 * catalog: adding and installing both run code from that JSON, so they stay
 * behind the buttons.
 */
export const ExtensionJsonPanel = ({
  text,
  setText,
  previewSignal = 0,
}: {
  text: string;
  setText: (text: string) => void;
  previewSignal?: number;
}) => {
  const [parsed, setParsed] = React.useState<Parsed | null>(null);
  const [message, setMessage] = React.useState("");
  const [external, setExternal] = React.useState("");
  const [working, setWorking] = React.useState(false);
  const { run, view, busy, start, close } = useExtensionRuns();

  const guard = async (fn: () => Promise<void>) => {
    setWorking(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setWorking(false);
    }
  };

  const parse = () =>
    guard(async () => {
      const p = await goSendJson<Parsed>("POST", "/api/go-data/extensions/parse", { text });
      setParsed(p);
      setMessage(p.info);
    });

  React.useEffect(() => {
    if (previewSignal) parse();
    // only a new signal parses; `text` was set in the same update
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewSignal]);

  const add = async (): Promise<boolean> => {
    try {
      const a = await goSendJson<Added>("POST", "/api/go-data/extensions/add", { text });
      setMessage(a.status);
      setExternal(a.json);
      return true;
    } catch (e) {
      setMessage(errorText(e));
      return false;
    }
  };

  const addOnly = () => guard(async () => void (await add()));

  // Added first (an entry already there is skipped), then installed one by one.
  const addAndInstall = () =>
    guard(async () => {
      const p = await goSendJson<Parsed>("POST", "/api/go-data/extensions/parse", { text });
      setParsed(p);
      if (!(await add())) return;
      start(
        p.entries.map((e) => ({
          op: "install" as const,
          name: e.name || e.package_name,
          package_name: e.package_name,
          proxy: e.proxy,
        }))
      );
    });

  const disabled = working || busy || !text.trim();

  return (
    <div className="flex w-full flex-col gap-3">
      <textarea
        className="border rounded-sm bg-background p-2 font-mono text-sm min-h-40"
        aria-label="Extension JSON"
        placeholder="Paste JSON object or array of objects here"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={disabled} onClick={parse}>
          Check JSON
        </Button>
        <Button variant="outline" disabled={disabled} onClick={addOnly}>
          Add to extensions.external.json
        </Button>
        <Button disabled={disabled} onClick={addAndInstall}>
          Add and install
        </Button>
      </div>
      {message && <div className="text-sm whitespace-pre-wrap">{message}</div>}
      {parsed && parsed.entries.length > 0 && (
        <table className="text-sm">
          <thead>
            <tr className="text-left border-b">
              <th className="py-1 pr-4">Name</th>
              <th className="py-1 pr-4">Package</th>
              <th className="py-1 pr-4">Class</th>
              <th className="py-1">Type</th>
            </tr>
          </thead>
          <tbody>
            {parsed.entries.map((e) => (
              <tr key={e.package_name} className="border-b border-border">
                <td className="py-1 pr-4">{e.name}</td>
                <td className="py-1 pr-4">
                  {e.package_name}
                  {e.proxy ? ` (${e.proxy})` : ""}
                </td>
                <td className="py-1 pr-4">{e.extension_class}</td>
                <td className="py-1">{e.extension_type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {external && (
        <details>
          <summary className="cursor-pointer text-sm">extensions.external.json now</summary>
          <pre className="mt-2 max-h-[40vh] overflow-auto rounded-sm bg-muted p-2 text-xs">
            {external}
          </pre>
        </details>
      )}
      <ExtensionRunDialog run={run} view={view} onClose={close} />
    </div>
  );
};
