import React from "react";
import { Link } from "react-router-dom";
import { AppWindowIcon, ChevronRightIcon, CodeIcon, CopyIcon, LockIcon, NetworkIcon, PackageIcon, PlayIcon, RotateCcwIcon, ShieldCheckIcon, SlidersHorizontalIcon, SquareIcon, ZapIcon, type LucideIcon } from "lucide-react";
import { Button } from "../components/ui/button";
import { HelpTip } from "../components/HelpTip";
import { Engine } from "./engine";
import { Page, StatusBar, WireLog } from "./ConfigRenderer";
import { errorText, goSendJson } from "../functions/goData";
import { Backend, EngineDef, STAGES, StageId, defaultBase, saveBase, stageHref, stageTitle } from "./registry";
import { isRunning, type BackendState } from "./useBackend";
import type { StageState } from "./stageState";
import { SchemaView } from "../schema-ui/SchemaView";
import { permissionItems, type PermissionItem } from "../ext-pages/permissions";

const dot = (s: BackendState) => (isRunning(s) ? "bg-green-500" : s.kind === "checking" ? "bg-yellow-400" : "bg-gray-400");
const word = (s: BackendState) => (isRunning(s) ? "running" : s.kind === "checking" ? "checking" : "not running");

/**
 * Start or stop one backend of the engine through the Go core: the Gradio engine, or its Gradio-free variant
 * (a second process of the same package). Only offered while the backend is at its router address: an address
 * typed in by hand is somebody else's process.
 */
const BackendControl = ({ def, which, state, base, stopBlocked }: { def: EngineDef; which: Backend; state: BackendState; base: string; stopBlocked: string }) => {
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState("");
  // the answer of the poll in useBackend ends the wait
  React.useEffect(() => {
    if (isRunning(state)) setPending(false);
  }, [state.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  if (base !== defaultBase(def.pkg, which)) return null;
  const root = `/api/go-data/engines/${encodeURIComponent(def.pkg)}`;
  // No variant would mean the engine's default process: name the one this row is about.
  const q = `?variant=${which}`;
  const run = async (what: "open" | "stop") => {
    setError("");
    setPending(true);
    try {
      await goSendJson("POST", `${root}/${what}${q}`, {});
      if (what === "stop") setPending(false);
    } catch (e) {
      setPending(false);
      setError(errorText(e));
    }
  };
  return (
    <span className="flex items-center gap-2">
      {isRunning(state) ? (
        // stopping is for the control port: disabled here, the reason on hover
        <span title={stopBlocked || "Stop this backend"}>
          <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-xs" disabled={!!stopBlocked} onClick={() => run("stop")}>
            {stopBlocked ? <LockIcon className="h-3 w-3" aria-hidden /> : <SquareIcon className="h-3 w-3" aria-hidden />}
            Stop
          </Button>
        </span>
      ) : (
        <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-xs" title="Start this backend" disabled={pending} onClick={() => run("open")}>
          <PlayIcon className="h-3 w-3" aria-hidden />
          {pending ? "Starting…" : "Start"}
        </Button>
      )}
      {error && <span className="text-red-600">{error}</span>}
    </span>
  );
};

/**
 * Says so when a backend is not at its own router address (a ?gradio= or ?shim= address kept in this browser, for development):
 * then the page talks to a process this app does not manage, and Start / Stop are not offered. Nothing at the usual address.
 */
const CustomAddress = ({ def, which, base }: { def: EngineDef; which: Backend; base: string }) => {
  if (base === defaultBase(def.pkg, which)) return null;
  return (
    <div className="flex items-center gap-1 text-amber-600" data-testid={`custom-address-${which}`}>
      <span className="min-w-0 flex-1 truncate" title={base}>
        Using another address: <code>{base}</code>
      </span>
      <Button
        size="sm"
        variant="ghost"
        className="h-6 gap-1 px-1.5 text-xs"
        title={`Back to ${defaultBase(def.pkg, which)}`}
        onClick={() => {
          saveBase(def.pkg, which, defaultBase(def.pkg, which));
          window.location.reload();
        }}
      >
        <RotateCcwIcon className="h-3 w-3" aria-hidden />
        Reset
      </Button>
    </div>
  );
};

/** One backend: its state and Start / Stop on top (what it is, on hover of the (?)), then whatever the page adds (its console). */
const BackendRow = ({
  def,
  which,
  state,
  base,
  title,
  blurb,
  stopBlocked,
  extra,
}: {
  def: EngineDef;
  which: Backend;
  state: BackendState;
  base: string;
  title: string;
  blurb: string;
  stopBlocked: string;
  extra?: React.ReactNode;
}) => (
  <div className="flex flex-col gap-1.5 rounded-md bg-muted/40 p-2.5" data-testid={`backend-${which}`}>
    <div className="flex items-center gap-2">
      <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${dot(state)}`} aria-hidden />
      <span className="font-medium">{title}</span>
      <HelpTip label={`What is the ${title}?`}>{blurb}</HelpTip>
      <span className="text-muted-foreground">{word(state)}</span>
      <span className="ml-auto">
        <BackendControl def={def} which={which} state={state} base={base} stopBlocked={stopBlocked} />
      </span>
    </div>
    <CustomAddress def={def} which={which} base={base} />
    {extra}
  </div>
);

/** The two backends of an engine: whether each answers, a button to start or stop it, and the address it answers on. */
export const BackendStatus = ({
  def,
  st,
  stopBlocked = "",
  extra,
}: {
  def: EngineDef;
  st: StageState;
  /** Why Stop cannot be used from this page ("" when it can). */
  stopBlocked?: string;
  extra?: (which: Backend) => React.ReactNode;
}) => (
  <div className="flex flex-col gap-2 text-xs" data-testid="backends">
    <BackendRow
      def={def}
      which="gradio"
      state={st.gradio}
      base={st.gradioBase}
      title="Gradio engine"
      stopBlocked={stopBlocked}
      blurb="The extension's own Gradio app. Behind the Gradio, Mirror and React views."
      extra={extra?.("gradio")}
    />
    <BackendRow def={def} which="shim" state={st.shim} base={st.shimBase} title="Gradio-free shim" blurb="The same engine without Gradio. Behind the Lite view." stopBlocked={stopBlocked} extra={extra?.("shim")} />
    {st.fallback && (
      <span className="text-amber-600" data-testid="fallback">
        The shim failed to start, so the engine runs on Gradio: {st.fallback}
      </span>
    )}
  </div>
);

/** One icon per view: Classic is a window (Gradio's own page), Mirror a copy of it, Lite the fast shim, Bundled a package. */
const STAGE_ICON: Record<StageId, LucideIcon> = {
  classic: AppWindowIcon,
  mirror: CopyIcon,
  lite: ZapIcon,
  bundled: PackageIcon,
};

/**
 * The views of one engine as a segmented control: the one shown is filled, one that cannot be shown right now is
 * dimmed (its reason is the tooltip), and the one the engine starts on carries a dot.
 */
export const StageLinks = ({ def, st, current }: { def: EngineDef; st: StageState; current?: StageId }) => (
  <nav className="inline-flex overflow-hidden rounded-md border text-sm" aria-label="Views">
    {STAGES.filter((s) => st.visible(s.id) || s.id === current).map((s, i) => {
      const reason = st.why(s.id);
      const here = s.id === current;
      const notSetUp = st.unsupported(s.id);
      const rank = st.preferredRank(s.id);
      return (
        <Link
          key={s.id}
          to={stageHref(def.pkg, s.id)}
          replace
          title={[s.blurb, notSetUp ? "This extension is not set up for this view" : "", rank ? `Preferred view number ${rank}` : "", reason ?? ""].filter(Boolean).join(". ")}
          aria-current={here ? "page" : undefined}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 ${i > 0 ? "border-l" : ""} ${
            here
              ? "bg-primary text-primary-foreground"
              : reason || notSetUp
                ? "text-muted-foreground hover:bg-muted"
                : "hover:bg-muted"
          }`}
        >
          {React.createElement(STAGE_ICON[s.id], { className: "h-3.5 w-3.5", "aria-hidden": true })}
          {stageTitle(s)}
          {s.id === st.defaultStage && (
            <span className="ml-1.5 text-[9px] align-middle" title="The engine starts on this view" aria-label="starts here">
              ●
            </span>
          )}
        </Link>
      );
    })}
  </nav>
);

/** The renderer stages (Mirror, Lite): one Engine over a backend, drawn by the registry of components. */
export const Rendered = ({ base }: { base: string }) => {
  const engine = React.useMemo(() => new Engine(base), [base]);
  // Which engine has its config: a new Engine (new address, hot reload) is not ready, whatever the last one was.
  const [loaded, setLoaded] = React.useState<Engine | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    let live = true;
    setError("");
    engine.load().then(
      () => {
        if (!live) return;
        setLoaded(engine);
        engine.start(); // the page is open: its load events run and its timers tick
      },
      (e) => live && setError(String(e?.message ?? e))
    );
    return () => {
      live = false;
      engine.stop();
    };
  }, [engine]);
  if (error) return <div className="p-3 text-sm text-red-600">{error}</div>;
  if (loaded !== engine) return null;
  return (
    <div>
      {/* the tab has the whole width; what is running and what it sends float over its corner, and take no room while idle */}
      <Page engine={engine} />
      <aside className="pointer-events-none fixed bottom-3 right-3 z-30 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2">
        <StatusBar engine={engine} className="pointer-events-auto w-full rounded-md border bg-background/95 p-2 shadow-lg" />
        <details className="pointer-events-auto w-full rounded-md border bg-background/95 shadow-lg" data-testid="wire">
          <summary className="cursor-pointer px-3 py-1.5 text-xs font-medium text-muted-foreground">What the page sends</summary>
          <div className="border-t p-2">
            <WireLog engine={engine} />
          </div>
        </details>
      </aside>
    </div>
  );
};

/** The Bundled stage: the extension page the engine's package brings (checked already: `why("bundled")` is empty). */
export const Bundled = ({ st }: { st: StageState }) => {
  const rec = st.bundled;
  if (!rec || rec.status !== "ok" || !rec.page || !rec.options) return null;
  return (
    <div className="flex flex-col gap-3" data-testid="bundled-page">
      <SchemaView key={rec.entry.id} json={rec.page} options={rec.options} />
    </div>
  );
};

const PERMISSION_ICON: Record<PermissionItem["id"], LucideIcon> = {
  page: ShieldCheckIcon,
  api: NetworkIcon,
  host: SlidersHorizontalIcon,
  code: CodeIcon,
};

/**
 * What the Bundled page may do, for the engine's settings popover: folded by default, and when open a list like a phone's
 * permissions (an icon, what the page may do in a few words, and the exact endpoints under it). Nothing when the engine has
 * no checked page.
 */
export const BundledPermissions = ({ st }: { st: StageState }) => {
  const [open, setOpen] = React.useState(false);
  const rec = st.bundled;
  if (!rec || rec.status !== "ok" || !rec.page || !rec.options) return null;
  const items = permissionItems(rec.entry, rec.page);
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3" data-testid="bundled-permissions">
      <button type="button" className="flex items-center gap-2 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ShieldCheckIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
        <span className="text-sm font-medium">What the React page is allowed to do</span>
        <span className="ml-auto text-xs text-muted-foreground">{items.length} permissions</span>
        <ChevronRightIcon className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />
      </button>
      {open && (
        <ul className="flex flex-col divide-y">
          {items.map((it) => {
            const Icon = PERMISSION_ICON[it.id];
            return (
              <li key={it.id} className="flex gap-3 py-2.5 first:pt-1 last:pb-0" data-testid={`permission-${it.id}`}>
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="text-sm font-medium">{it.title}</div>
                  <p className="text-xs text-muted-foreground">{it.detail}</p>
                  {it.rows.length > 0 && (
                    <ul className="mt-1 flex flex-col gap-1">
                      {it.rows.map((r) => (
                        <li key={r.label + r.value} className="flex flex-wrap items-baseline gap-x-2 rounded bg-muted/50 px-2 py-1 text-xs">
                          <span className="font-medium">{r.label}</span>
                          <code className="min-w-0 break-all text-muted-foreground">{r.value}</code>
                          {r.note && <span className="text-muted-foreground">· {r.note}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
