import React from "react";
import { Template } from "../../components/Template";
import { ExtensionJsonPanel } from "../../components/ExtensionJsonPanel";
import { useFramedPage } from "../../lib/useFramedPage";
import { PrivilegeNotice } from "../../components/PrivilegeNotice";
import { usePrivileges } from "../../functions/privileges";

const CATALOG_URL = "https://rsxdalv.github.io/tts-webui-extension-catalog/";
const CATALOG_ORIGIN = "https://rsxdalv.github.io";

/**
 * The online extension catalog (a web page of its own, on another origin) in a
 * frame. Its Install button posts the entry to this page; the entry lands in
 * the panel below as a preview only. Adding it to extensions.external.json and
 * installing it run code from that JSON, so they stay behind the panel's
 * buttons. The frame is cross-origin, and the message is accepted only from
 * that origin and that frame.
 */
const ExtensionCatalogPage = () => {
  useFramedPage();
  const privileges = usePrivileges();
  const frame = React.useRef<HTMLIFrameElement>(null);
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

  return (
    <Template title="Extension Catalog">
      <div className="flex w-full flex-col gap-3 p-4">
        <p className="text-sm">
          Browse the online catalog and press Install on an entry: it appears below, where you
          can add it to <code>extensions.external.json</code> and install it. The catalog is a
          page from {new URL(CATALOG_URL).host} and needs the internet;{" "}
          <a className="underline" href={CATALOG_URL} target="_blank" rel="noreferrer">
            open it in its own tab
          </a>{" "}
          if the frame stays empty (the entry can then be pasted below).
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
        <ExtensionJsonPanel text={text} setText={setText} previewSignal={signal} />
      </div>
    </Template>
  );
};

export default ExtensionCatalogPage;
