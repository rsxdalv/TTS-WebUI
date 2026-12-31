import React from "react";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { errorText, goGetJson, goSendJson } from "../../functions/goData";
import { controlUrl, usePrivilegesAnswer, type Privileges } from "../../functions/privileges";

/**
 * Sharing the app through qURL links (core/react_ui_backend/core_share.go).
 * Off until someone turns it on here, each run. Turning it on and making links
 * are done on the control port; turning it off also works on the normal one.
 * Someone on a share link is only told that they are on one.
 */
type Share = {
  state: "off" | "starting" | "on" | "stopping";
  available: boolean;
  installed: boolean;
  /** The qurl version step 1 downloads, when there is no qurl yet. */
  download?: string;
  consented: boolean;
  ttls: string[];
  notice?: string;
  error?: string;
};

type Link = { url: string; expires_at?: string; single_use: boolean };

const TERMS = "https://layerv.ai/terms/";
const PRIVACY = "https://layerv.ai/privacy/";
const TRUST = "https://layerv.ai/trust/";
const CLI = "https://layerv.ai/cli/";
const SOURCE = "https://github.com/layervai/qurl-integrations/releases";
const PATH = "/api/go-data/share";

const TTL_LABELS: Record<string, string> = { "15m": "15 minutes", "1h": "1 hour", "24h": "24 hours" };

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a className="underline underline-offset-2" href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

export const SharingSettings = () => {
  // Asked first: a share-link visitor is refused everything about sharing, so nothing else is requested for them.
  const answer = usePrivilegesAnswer();

  if (!answer) return null;
  if (!answer.privileges?.visitor) return <OwnerSharing privileges={answer.privileges} />;
  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <h2 className="text-lg font-semibold">Sharing</h2>
      <p className="text-sm">
        You are on a shared link. The person running this app shared it with you, and only they can change or stop
        sharing.
      </p>
    </div>
  );
};

const OwnerSharing = ({ privileges }: { privileges: Privileges | null }) => {
  const [share, setShare] = React.useState<Share | null>(null);
  const [agreed, setAgreed] = React.useState(false);
  const [ttl, setTtl] = React.useState("1h");
  const [link, setLink] = React.useState<Link | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const onlyOnControl = privileges?.mode === "blocked";

  const refresh = React.useCallback(async (signal?: AbortSignal) => {
    const s = await goGetJson<Share>(PATH, signal);
    setShare(s);
    return s;
  }, []);

  React.useEffect(() => {
    const ac = new AbortController();
    refresh(ac.signal)
      .then((s) => setAgreed(s.consented))
      .catch((e) => !ac.signal.aborted && setError(errorText(e)));
    return () => ac.abort();
  }, [refresh]);

  // Starting takes a while, and qurl can stop on its own: keep the page current.
  const state = share?.state;
  React.useEffect(() => {
    if (!state || state === "off") return;
    const id = window.setInterval(
      () => void refresh().catch(() => undefined),
      state === "on" ? 5000 : 1000,
    );
    return () => window.clearInterval(id);
  }, [state, refresh]);

  const send = async (what: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await what();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const download = () =>
    send(async () => setShare(await goSendJson<Share>("POST", `${PATH}/download`, { accept_terms: agreed })));
  const start = () =>
    send(async () => setShare(await goSendJson<Share>("POST", `${PATH}/start`, { accept_terms: agreed })));
  const stop = () =>
    send(async () => {
      setShare(await goSendJson<Share>("POST", `${PATH}/stop`, {}));
      setLink(null);
    });
  const newLink = () =>
    send(async () => {
      setCopied(false);
      setLink(await goSendJson<Link>("POST", `${PATH}/link`, { ttl }));
    });
  const copy = () => {
    // Not offered on plain http from another machine; the field can be selected by hand.
    navigator.clipboard?.writeText(link?.url ?? "").then(
      () => setCopied(true),
      () => undefined,
    );
  };

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <h2 className="text-lg font-semibold">Sharing</h2>
      <p className="text-sm text-muted-foreground">
        Give someone a private link to this app with <Out href="https://layerv.ai/">qURL</Out> by LayerV. The app
        keeps running on this computer.
      </p>

      {onlyOnControl && privileges && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
          Sharing is turned on from the control port, not here:{" "}
          <a className="underline" href={controlUrl(privileges, "/settings/sharing")}>
            open Sharing there
          </a>
          .
        </p>
      )}

      {share && (
        <Card>
          <CardHeader>
            <CardTitle>
              {{ off: "Sharing is off", starting: "Starting...", on: "Sharing is on", stopping: "Stopping..." }[share.state]}
            </CardTitle>
            <CardDescription>
              Anyone who opens one of your links can use this app: generate audio, see your saved outputs and use
              installed extensions, with whatever those can do. They cannot install extensions, change server
              settings or do what is limited to this computer. Share links only with people you trust.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {!share.available ? (
              <p className="text-sm">Sharing needs the app to be running.</p>
            ) : share.state === "off" ? (
              <>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                  />
                  <span>
                    I agree to LayerV's <Out href={TERMS}>Terms of Service</Out> and{" "}
                    <Out href={PRIVACY}>Privacy Policy</Out>. Enabling qURL shares this local instance through
                    qURL's private access links.
                  </span>
                </label>

                <section className="flex flex-col items-start gap-2 text-sm" aria-labelledby="share-step-1">
                  <h3 id="share-step-1" className="font-semibold">
                    Step 1: Download the qurl tool
                  </h3>
                  {share.installed ? (
                    <p>Done. qurl is on this computer.</p>
                  ) : share.download ? (
                    <>
                      <p>
                        Downloads LayerV's <code>qurl</code> {share.download} from{" "}
                        <Out href={SOURCE}>their GitHub releases</Out> into this app's <code>data/qurl-bin</code>{" "}
                        folder and checks it. Nothing is shared yet.
                      </p>
                      <Button onClick={download} disabled={!agreed || busy || onlyOnControl}>
                        {busy ? "Downloading..." : "Download qurl"}
                      </Button>
                    </>
                  ) : (
                    <p>
                      There is no download for this system. <Out href={CLI}>Install qurl yourself</Out>, then
                      reopen this page.
                    </p>
                  )}
                </section>

                <section className="flex flex-col items-start gap-2 text-sm" aria-labelledby="share-step-2">
                  <h3 id="share-step-2" className="font-semibold">
                    Step 2: Enable qURL
                  </h3>
                  <p>
                    {share.installed
                      ? "Starts sharing this app. You then make a link for each person."
                      : "Available after step 1."}
                  </p>
                  <Button onClick={start} disabled={!share.installed || !agreed || busy || onlyOnControl}>
                    Enable qURL
                  </Button>
                </section>
              </>
            ) : (
              <>
                {share.notice && <p className="whitespace-pre-line text-sm">{share.notice}</p>}
                {share.state === "on" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-sm" htmlFor="share-ttl">
                      Link lasts
                    </label>
                    <select
                      id="share-ttl"
                      className="rounded-md border bg-background px-2 py-1.5 text-sm"
                      value={ttl}
                      onChange={(e) => setTtl(e.target.value)}
                    >
                      {share.ttls.map((t) => (
                        <option key={t} value={t}>
                          {TTL_LABELS[t] ?? t}
                        </option>
                      ))}
                    </select>
                    <Button onClick={newLink} disabled={busy || onlyOnControl}>
                      New link
                    </Button>
                  </div>
                )}
                {link && share.state === "on" && (
                  <div className="flex flex-col gap-1">
                    <div className="flex gap-2">
                      <input
                        aria-label="Access link"
                        readOnly
                        className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1.5 font-mono text-xs"
                        value={link.url}
                        onFocus={(e) => e.target.select()}
                      />
                      <Button variant="outline" onClick={copy}>
                        {copied ? "Copied" : "Copy"}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {link.single_use ? "Works once: make a new link for each person." : "Can be opened more than once."}
                      {link.expires_at && ` Expires ${new Date(link.expires_at).toLocaleString()}.`} It is not stored
                      here.
                    </p>
                  </div>
                )}
                <div>
                  <Button variant="outline" onClick={stop} disabled={busy}>
                    Stop sharing
                  </Button>
                </div>
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Traffic to your links passes through LayerV's servers.{" "}
              <Out href={TRUST}>What LayerV sees and what stays on your computer</Out>.
            </p>
          </CardContent>
        </Card>
      )}

      {(error || share?.error) && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error || share?.error}
        </p>
      )}
    </div>
  );
};
