import React from "react";
import { useNavigate } from "react-router-dom";
import { createBridge, type HostActions, type KV } from "./bridge";
import { buildFrameDocument, readHostTheme } from "./frameDocument";
import { PROTOCOL_VERSION, parseManifest, type FrameManifest } from "./protocol";

/**
 * Lane D: an untrusted, free-form page of an extension (or of a marketplace entry that is one HTML file).
 *
 * The frame is an iframe with `sandbox` and no `allow-same-origin`, so it has an opaque origin: it cannot read this
 * page, its storage or its cookies, and its requests carry `Origin: null`, which the app's API guard refuses. Its
 * document opens with a CSP that allows no network. It talks to the host only over a private MessageChannel,
 * handed over once to the window this component created, and the bridge answers only what the manifest allows.
 *
 * Never add `allow-same-origin` here: with `allow-scripts` it would undo all of the above (SECURITY-NOTES rule 2).
 */

let player: HTMLAudioElement | null = null;
const defaultPlay = (url: string) => {
  player?.pause();
  player = new Audio(url);
  void player.play().catch(() => {});
};

const localKV = (id: string): KV => {
  const key = `tts-frame:${id}`;
  return {
    load() {
      try {
        const v = JSON.parse(localStorage.getItem(key) ?? "{}");
        return v && typeof v === "object" && !Array.isArray(v) ? v : {};
      } catch {
        return {};
      }
    },
    save(rec) {
      try {
        localStorage.setItem(key, JSON.stringify(rec));
      } catch {
        // storage is full or blocked: the frame's own copy is just not kept
      }
    },
  };
};

export type SandboxFrameProps = {
  manifest: FrameManifest;
  /** The frame's page: one HTML document, scripts and styles inline, media as data: URLs. */
  html: string;
  /** Replaces what the host does for a call; the bridge still decides whether the call is allowed. */
  actions?: Partial<HostActions>;
  /** A caption under the frame that names what it may do. On by default: a frame is someone else's code. */
  showBadge?: boolean;
  className?: string;
};

export function SandboxFrame({ manifest: raw, html, actions: override, showBadge = true, className }: SandboxFrameProps) {
  const parsed = React.useMemo(() => parseManifest(raw), [raw]);
  if (!parsed.ok) return <FrameNotice text={`This frame was not loaded: ${parsed.error}.`} />;
  return <Frame manifest={parsed.manifest} html={html} override={override} showBadge={showBadge} className={className} />;
}

const FrameNotice = ({ text }: { text: string }) => (
  <div role="alert" className="rounded-md border border-destructive/50 p-3 text-sm text-destructive">
    {text}
  </div>
);

function Frame({
  manifest,
  html,
  override,
  showBadge,
  className,
}: {
  manifest: FrameManifest;
  html: string;
  override?: Partial<HostActions>;
  showBadge: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const ref = React.useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = React.useState(160);
  const [lost, setLost] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<{ text: string; error: boolean } | null>(null);
  const noticeTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const loads = React.useRef(0);

  // What the host does for the frame, kept in a ref so a new render does not rebuild the bridge.
  const actions = React.useRef<HostActions>(null as unknown as HostActions);
  actions.current = {
    resize: override?.resize ?? setHeight,
    // The app has no toaster to borrow, so a frame's message is a line under the frame, which also shows whose it is.
    toast:
      override?.toast ??
      ((t) => {
        clearTimeout(noticeTimer.current);
        setNotice({ text: `${t.title ?? manifest.title}: ${t.description}`, error: t.kind === "error" });
        noticeTimer.current = setTimeout(() => setNotice(null), 8000);
      }),
    playAudio: override?.playAudio ?? defaultPlay,
    navigate: override?.navigate ?? ((path) => navigate(path)),
  };

  // The document is built once per page and manifest: a changed srcdoc would reload the frame and lose its state.
  const doc = React.useMemo(() => buildFrameDocument(html, readHostTheme()), [html]);
  const key = manifest.id + ":" + manifest.permissions.join(",") + ":" + (manifest.engine ?? "");

  React.useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    loads.current = 0;
    let channel: MessageChannel | null = null;
    const bridge = createBridge({
      manifest,
      kv: localKV(manifest.id),
      actions: {
        resize: (h) => actions.current.resize(h),
        toast: (t) => actions.current.toast(t),
        playAudio: (u) => actions.current.playAudio(u),
        navigate: (p) => actions.current.navigate(p),
      },
    });

    // Only a hello from this iframe's own window, in this version, and only once: after that the channel is the way in.
    const onHello = (e: MessageEvent) => {
      const d = e.data;
      if (channel || e.source !== frame.contentWindow || !d || d.tts !== "hello" || d.v !== PROTOCOL_VERSION) return;
      channel = new MessageChannel();
      const port = channel.port1;
      port.onmessage = async (m) => {
        const res = await bridge.handle(m.data);
        if (res) port.postMessage(res);
      };
      frame.contentWindow!.postMessage({ tts: "port", v: PROTOCOL_VERSION, theme: readHostTheme() }, "*", [channel.port2]);
    };
    window.addEventListener("message", onHello);

    // The host's theme follows to the frame.
    const watch = new MutationObserver(() => channel?.port1.postMessage({ event: "theme", theme: readHostTheme() }));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      window.removeEventListener("message", onHello);
      watch.disconnect();
      channel?.port1.close();
    };
    // the frame is rebuilt only when what it is changes
  }, [key, doc]);

  // The page loads once. A second load means the frame navigated itself somewhere else (sandbox does not stop that,
  // only top navigation): whatever is there now is not the page the user installed, so the channel is cut and
  // the frame is removed.
  const onLoad = () => {
    loads.current += 1;
    if (loads.current > 1) setLost("The frame tried to open another page and was stopped.");
  };

  if (lost) return <FrameNotice text={lost} />;
  return (
    <div className={className}>
      <iframe
        ref={ref}
        key={key}
        title={manifest.title}
        // no allow-same-origin, no allow-top-navigation, no allow-popups, no allow-modals; see the header
        sandbox="allow-scripts allow-downloads"
        referrerPolicy="no-referrer"
        srcDoc={doc}
        onLoad={onLoad}
        className="block w-full border-0"
        style={{ height }}
      />
      {notice && (
        <p role="status" data-testid="frame-notice" className={`mt-1 rounded-md border px-2 py-1 text-sm ${notice.error ? "border-destructive/50 text-destructive" : "bg-muted"}`}>
          {notice.text}
        </p>
      )}
      {showBadge && (
        <p className="mt-1 text-xs text-muted-foreground" data-testid="frame-badge">
          Sandboxed frame “{manifest.title}”
          {manifest.permissions.length ? `: may use ${manifest.permissions.join(", ")}` : ": no permissions"}
          {manifest.engine ? ` (engine ${manifest.engine})` : ""}.
        </p>
      )}
    </div>
  );
}
