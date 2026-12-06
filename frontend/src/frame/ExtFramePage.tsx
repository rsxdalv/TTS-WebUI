import React from "react";
import { Button } from "../components/ui/button";
import { SandboxFrame } from "./SandboxFrame";
import { browserStore, clearConsent, describePermissions, needsConsent, readConsent, writeConsent } from "./consent";
import { parseManifest, type FrameManifest } from "./protocol";

/** One frame entry of /ext-ui/manifest.json. */
export type ManifestFrame = {
  id: string;
  name?: string;
  /** Where the page's HTML is served as text. */
  url: string;
  permissions: string[];
  engine?: string;
  nav?: { label: string; group?: string };
};

/** The frame's manifest as the bridge uses it, or the reason the entry is refused. */
export const frameManifestOf = (f: ManifestFrame) =>
  parseManifest({ id: f.id, title: f.name || f.id, permissions: f.permissions, engine: f.engine });

const ConsentCard = ({ m, onAllow }: { m: FrameManifest; onAllow: () => void }) => (
  <div className="flex max-w-xl flex-col gap-3 rounded-md border p-4" data-testid="frame-consent">
    <h2 className="text-lg font-semibold">“{m.title}” asks for permission</h2>
    <p className="text-sm text-muted-foreground">
      This page is made by the extension&apos;s author, not by this app. It runs in a closed box with no network. If you allow it, it may:
    </p>
    <ul className="list-disc pl-5 text-sm">
      {describePermissions(m).map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
    <p className="text-sm text-muted-foreground">It cannot read this app, your files, other pages, or your settings.</p>
    <div>
      <Button onClick={onAllow}>Allow and open</Button>
    </div>
  </div>
);

/**
 * The page of a frame entry: the consent card until the user allows what it asks for, then the frame. The HTML is
 * fetched only after that.
 */
export function ExtFramePage({ frame }: { frame: ManifestFrame }) {
  const parsed = React.useMemo(() => frameManifestOf(frame), [frame]);
  const store = React.useMemo(browserStore, []);
  const [rev, setRev] = React.useState(0);
  const m = parsed.ok ? parsed.manifest : undefined;
  const allowed = React.useMemo(() => !!m && !needsConsent(readConsent(store, m.id), m), [store, m, rev]);
  const [html, setHtml] = React.useState<{ text?: string; error?: string }>({});

  React.useEffect(() => {
    if (!allowed) return;
    let live = true;
    setHtml({});
    fetch(frame.url, { credentials: "omit" })
      .then(async (r) => {
        if (!r.ok) throw new Error(`${r.status} ${r.statusText}`.trim());
        return r.text();
      })
      .then((text) => live && setHtml({ text }))
      .catch((e) => live && setHtml({ error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [allowed, frame.url]);

  if (!m) return <p className="p-4 text-destructive" role="alert">This frame was not loaded: {parsed.ok ? "" : parsed.error}.</p>;
  if (!allowed) {
    return (
      <div className="p-4">
        <ConsentCard
          m={m}
          onAllow={() => {
            writeConsent(store, m.id, m);
            setRev((r) => r + 1);
          }}
        />
      </div>
    );
  }
  if (html.error) return <p className="p-4 text-destructive" role="alert">The page could not be loaded: {html.error}</p>;
  if (html.text === undefined) return <p className="p-4 text-muted-foreground">Loading…</p>;
  return (
    <div className="flex w-full flex-col gap-2 p-4">
      <SandboxFrame manifest={m} html={html.text} />
      {m.permissions.length > 0 && (
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              clearConsent(store, m.id);
              setRev((r) => r + 1);
            }}
          >
            Take back its permissions
          </Button>
        </div>
      )}
    </div>
  );
}
