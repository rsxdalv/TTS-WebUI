import React from "react";
import { createLucideIcon, CpuIcon, GaugeIcon, Loader2Icon, ThermometerIcon, ZapIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "../../lib/utils";
import { errorText, goSendJson } from "../../functions/goData";
import { useGradioTabs } from "../../functions/gradioTabs";
import type { GPUInfo, GPUSource } from "../../types/GPUInfo";

/**
 * GPU status, from the Go core (nvidia-smi; no Python or Gradio needed).
 *
 * It lives in the sidebar footer, on every page, as a one-line VRAM readout that
 * opens the details; there is no page to go to. It is not drawn on a machine
 * without an NVIDIA GPU. The details are also used by /tools/gpu_info, which is
 * no longer in the menu.
 *
 * One poller serves every user of useGpuInfo: the sidebar is mounted again on
 * each navigation, so the last answer is kept here and shown at once.
 */

const INTERVAL_MS = 3000;

let latest: GPUInfo[] | null = null;
let latestKey = "";
let failed = "";
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

let lastPollAt = 0;

const poll = async () => {
  if (document.hidden) return;
  lastPollAt = Date.now();
  try {
    const r = await fetch("/api/go-data/gpu-info", { cache: "no-store" });
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
    const data = await r.json();
    const next: GPUInfo[] = Array.isArray(data) ? data : [];
    const key = JSON.stringify(next);
    if (key === latestKey && !failed) return;
    latest = next;
    latestKey = key;
    failed = "";
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message === failed) return;
    failed = message;
  }
  listeners.forEach((l) => l());
};

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  if (listeners.size === 1) {
    // A new page mounts the sidebar again: do not ask again within a poll interval.
    if (latest === null || Date.now() - lastPollAt >= INTERVAL_MS) poll();
    timer = setInterval(poll, INTERVAL_MS);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
};

/** `gpus` is null until the first answer, [] when there is no NVIDIA GPU. */
export const useGpuInfo = (): { gpus: GPUInfo[] | null; error: string } => {
  const gpus = React.useSyncExternalStore(subscribe, () => latest, () => null);
  const error = React.useSyncExternalStore(subscribe, () => failed, () => "");
  return { gpus, error };
};

const gb = (mb: number) => (mb / 1024).toFixed(1);
const shortName = (name: string) => name.replace(/^NVIDIA\s+(GeForce\s+)?/i, "");
const percent = (g: GPUInfo) => (g.vram > 0 ? Math.min(100, (g.used_vram_total / g.vram) * 100) : 0);
const level = (pct: number) =>
  pct >= 90 ? "bg-red-500" : pct >= 75 ? "bg-amber-500" : "bg-emerald-500";

const Bar = ({ pct, className, color }: { pct: number; className?: string; color?: string }) => (
  <div className={cn("h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700", className)}>
    <div
      className={cn("h-full rounded-full transition-[width]", color ?? level(pct))}
      style={{ width: `${pct}%` }}
    />
  </div>
);

/** One kind of VRAM use: its size in MB and its share of the card, over a bar of that share. */
const MemoryRow = ({
  label,
  mb,
  total,
  color,
}: {
  label: string;
  mb: number;
  total: number;
  color: string;
}) => {
  const share = total > 0 ? Math.min(100, (mb / total) * 100) : 0;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="text-gray-500">{label}</span>
        <span className="font-medium tabular-nums">
          {mb.toFixed(0)} MB · {share < 10 && share > 0 ? share.toFixed(1) : share.toFixed(0)}%
        </span>
      </div>
      <Bar pct={share} color={color} />
    </div>
  );
};

/** Display names of the engines, by package (the same catalog the menu reads). */
const useEngineNames = () => {
  const tabs = useGradioTabs();
  return React.useMemo(() => {
    const names = new Map<string, string>();
    tabs?.forEach((group) => group.children.forEach((t) => t.pkg && names.set(t.pkg, t.label)));
    return names;
  }, [tabs]);
};

/** The route that stops a source's process; undefined for one the app cannot stop. */
const stopPath = ({ package: pkg, platform, variant }: GPUSource) => {
  if (pkg === "audiocpp") return "/api/go-data/audiocpp/stop";
  if (pkg && platform === "PyTorch")
    return `/api/go-data/engines/${encodeURIComponent(pkg)}/stop?variant=${variant || "gradio"}`;
  return undefined;
};

/** The eject sign, drawn like a lucide icon (lucide-react has none). */
const EjectIcon = createLucideIcon("Eject", [
  ["path", { d: "M12 5 5 14h14Z", key: "triangle" }],
  ["path", { d: "M5 19h14", key: "bar" }],
]);

/**
 * Why an eject failed. A bare 404 means the server has no such route: it was
 * started before the page was updated, so only a restart helps.
 */
const ejectError = (message: string) =>
  message.startsWith("404")
    ? "The running server is older than this page (404). Restart TTS WebUI, then eject again."
    : message;

/**
 * One process of the app: its name, what runs it, and its memory over a thin bar
 * of its share of the card, with an eject button that shuts it down. It starts
 * again the next time it is used.
 */
const SourceRow = ({ source, name, total }: { source: GPUSource; name: string; total: number }) => {
  const share = total > 0 ? Math.min(100, (source.vram_mb / total) * 100) : 0;
  // Stays true after a successful stop: the row goes away with the next measurement.
  const [stopping, setStopping] = React.useState(false);
  const [error, setError] = React.useState("");
  const path = stopPath(source);
  const eject = async (url: string) => {
    setStopping(true);
    setError("");
    try {
      await goSendJson("POST", url, {});
    } catch (e) {
      setStopping(false);
      setError(ejectError(errorText(e)));
    }
  };
  return (
    <div className="ml-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{name}</span>
          <span className="shrink-0 rounded-sm border px-1 text-[10px] leading-4 text-gray-500">
            {source.platform}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="tabular-nums">{source.vram_mb.toFixed(0)} MB</span>
          {path && (
            <button
              type="button"
              onClick={() => eject(path)}
              disabled={stopping}
              aria-label={`Eject ${name}`}
              title={`Eject ${name}: shuts it down to free its memory. It starts again the next time you use it.`}
              className="rounded-sm p-0.5 text-gray-400 hover:bg-gray-100 hover:text-red-600 dark:hover:bg-gray-800"
            >
              {stopping ? (
                <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <EjectIcon className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </span>
      </div>
      <Bar pct={share} color="bg-sky-400" className="mt-0.5 h-1" />
      {error && <div className="mt-0.5 text-xs text-red-600">{error}</div>}
    </div>
  );
};

/**
 * Who holds the card's memory: all of it, the app's share with each engine and
 * the platform it runs on (PyTorch, audio.cpp), and everything else. The app's
 * numbers are what its processes hold on the card, which for PyTorch includes
 * what its allocator keeps cached.
 */
const VramBreakdown = ({ g }: { g: GPUInfo }) => {
  const names = useEngineNames();
  const used = g.used_vram_total;
  const system = (
    <MemoryRow label="Used VRAM (system)" mb={used} total={g.vram} color={level(percent(g))} />
  );
  if (g.sources_measured === undefined) return system; // the first measurement is not in yet
  if (!g.sources_measured)
    return (
      <>
        {system}
        <div className="text-xs text-gray-500">
          TTS WebUI's own share is not measured on this system.
        </div>
      </>
    );
  const sources = [...(g.sources ?? [])].sort((a, b) => b.vram_mb - a.vram_mb);
  const own = g.used_vram;
  return (
    <>
      {system}
      <div className="flex flex-col gap-1.5">
        <MemoryRow label="TTS WebUI" mb={own} total={g.vram} color="bg-sky-500" />
        {sources.map((s) => (
          <SourceRow key={`${s.package ?? s.name}-${s.pid}`} source={s} name={(s.package && names.get(s.package)) || s.name} total={g.vram} />
        ))}
        {!sources.length && (
          <div className="ml-3 text-xs text-gray-500">Nothing of TTS WebUI is running.</div>
        )}
      </div>
      <MemoryRow label="Other applications" mb={Math.max(0, used - own)} total={g.vram} color="bg-gray-400" />
    </>
  );
};

const Stat = ({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) => (
  <div className="flex items-center gap-2">
    <Icon className="h-4 w-4 shrink-0 text-gray-400" />
    <div className="min-w-0">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="truncate text-sm font-medium">{value}</div>
    </div>
  </div>
);

/** What nvidia-smi can say about each GPU, and whose memory is whose. */
export const GPUDetails = ({ className }: { className?: string }) => {
  const { gpus, error } = useGpuInfo();
  if (!gpus && !error) return <div className="text-sm text-gray-500">Loading GPU info…</div>;
  if (!gpus) return <div className="text-sm text-red-600">GPU info is not available: {error}</div>;
  if (!gpus.length)
    return (
      <div className="text-sm text-gray-600 dark:text-gray-400">
        No NVIDIA GPU found (nvidia-smi is missing or reports no device).
      </div>
    );
  return (
    <div className={cn("flex flex-col gap-5", className)}>
      {gpus.map((g) => {
        return (
          <section key={g.idx} className="flex flex-col gap-3">
            <div className="font-medium">
              {g.name}
              {gpus.length > 1 && <span className="ml-2 text-xs text-gray-500">GPU {g.idx}</span>}
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between text-sm">
                <span className="text-gray-500">VRAM</span>
                <span className="font-medium tabular-nums">
                  {gb(g.used_vram_total)} / {gb(g.vram)} GB
                </span>
              </div>
              <VramBreakdown g={g} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Stat icon={GaugeIcon} label="Utilization" value={`${g.utilization}%`} />
              <Stat icon={ThermometerIcon} label="Temperature" value={`${g.temperature}°C`} />
              <Stat icon={ZapIcon} label="Power draw" value={`${g.power_draw} W`} />
              <Stat
                icon={CpuIcon}
                label="Compute capability"
                value={g.cuda_capabilities.length ? g.cuda_capabilities.join(".") : "unknown"}
              />
            </div>
            {g.cuda_version && (
              <div className="text-xs text-gray-500">CUDA {g.cuda_version} (driver)</div>
            )}
          </section>
        );
      })}
    </div>
  );
};

/**
 * The sidebar footer's GPU line: name and used / total VRAM over a bar, or just
 * an icon over a bar on the thin rail. Click for the details.
 */
export const GPUStatus = ({ collapsed }: { collapsed: boolean }) => {
  const { gpus } = useGpuInfo();
  if (!gpus?.length) return null;
  const g = gpus[0];
  const pct = percent(g);
  const summary = `${shortName(g.name)}${gpus.length > 1 ? ` +${gpus.length - 1}` : ""}`;
  const title = `GPU: ${gb(g.used_vram_total)} / ${gb(g.vram)} GB VRAM, ${g.utilization}% busy`;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={title}
          title={collapsed ? title : undefined}
          className={cn(
            "flex rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100",
            collapsed
              ? "h-9 w-8 flex-col items-center justify-center gap-1"
              : "w-full flex-col gap-1.5 px-2.5 py-1.5 text-left",
          )}
        >
          {collapsed ? (
            <>
              <CpuIcon className="h-4 w-4" />
              <Bar pct={pct} className="w-5" />
            </>
          ) : (
            <>
              <span className="flex items-center gap-2.5">
                <CpuIcon className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{summary}</span>
                <span className="shrink-0 text-xs tabular-nums text-gray-500">
                  {gb(g.used_vram_total)} / {gb(g.vram)} GB
                </span>
              </span>
              <Bar pct={pct} />
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={collapsed ? "right" : "top"}
        align={collapsed ? "end" : "start"}
        className="w-72 max-h-[80vh] overflow-y-auto"
      >
        <GPUDetails />
      </PopoverContent>
    </Popover>
  );
};
