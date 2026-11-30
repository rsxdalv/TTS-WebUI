import React from "react";
import { useLocation } from "react-router-dom";
import { Template } from "../../components/Template";
import { ExtensionJsonPanel } from "../../components/ExtensionJsonPanel";
import { useFramedPage } from "../../lib/useFramedPage";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { usePrivileges } from "../../functions/privileges";

const CATALOG_URL = "https://rsxdalv.github.io/tts-webui-extension-catalog/";
const CATALOG_ORIGIN = "https://rsxdalv.github.io";

/** The id of the "Add from JSON" section: /tools/extension-catalog#add-from-json opens the page there. */
export const ADD_FROM_JSON_ID = "add-from-json";

/**
 * The online extension catalog (a web page of its own, on another origin) in a
 * frame, and under it "Add from JSON": the entry the catalog's Install button
 * sends lands there as a preview only, and an entry pasted by hand takes the
 * same steps (check it, add it to extensions.external.json, install it). Adding
 * and installing run code from that JSON, so they stay behind the buttons. The
 * frame is cross-origin, and the message is accepted only from that origin and
 * that frame.
 */
const ExtensionCatalogPage = () => {
  useFramedPage();
  const privileges = usePrivileges();
  const { hash } = useLocation();
  const frame = React.useRef<HTMLIFrameElement>(null);
  const section = React.useRef<HTMLElement>(null);
  const [text, setText] = React.useState("");
  const [signal, setSignal] = React.useState(0);

  React.useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== CATALOG_ORIGIN) return;
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      if (!event.data || event.data.type !== "install-extension") return;
      setText(JSON.stringify(event.data.data, null, 2));
      setSignal((n) => n + 1);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // The entry arrives below the fold (the frame is tall): bring the section into view. The link with the
  // #add-from-json hash does the same on load.
  React.useEffect(() => {
    if (signal || hash === `#${ADD_FROM_JSON_ID}`) section.current?.scrollIntoView({ block: "start" });
  }, [signal, hash]);

  return (
    <Template title="Extension Catalog">
      <div className="flex w-full flex-col gap-3 p-4">
        <p className="text-sm">
          Browse the online catalog and press Install on an entry: it appears under{" "}
          <a className="underline" href={`#${ADD_FROM_JSON_ID}`}>
            Add from JSON
          </a>
          , where you can add it to <code>extensions.external.json</code> and install it. The catalog is a page from{" "}
          {new URL(CATALOG_URL).host} and needs the internet;{" "}
          <a className="underline" href={CATALOG_URL} target="_blank" rel="noreferrer">
            open it in its own tab
          </a>{" "}
          if the frame stays empty.
        </p>
        <PrivilegeNotice privileges={privileges} what="Installing extensions" />
        <iframe
          ref={frame}
          title="TTS WebUI Extension Catalog"
          src={`${CATALOG_URL}?iframe=true`}
          className="w-full rounded-sm border-0"
          style={{ height: "70vh" }}
          // The page's own scripts and storage (its origin is not this app's);
          // no top-level navigation of this app.
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
          referrerPolicy="no-referrer"
        />
        <section
          id={ADD_FROM_JSON_ID}
          ref={section}
          className="flex scroll-mt-4 flex-col gap-2 rounded-md border bg-background p-4"
          data-testid="add-from-json"
        >
          <h2 className="text-lg font-semibold">Add from JSON</h2>
          <p className="text-sm text-muted-foreground">
            Paste one extension JSON object, or an array of them (an entry from the catalog, or your own). They are
            checked and previewed first; then they can be added to <code>extensions.external.json</code> and installed
            right away.
          </p>
          <ExtensionJsonPanel text={text} setText={setText} previewSignal={signal} />
        </section>
      </div>
    </Template>
  );
};

export default ExtensionCatalogPage;
