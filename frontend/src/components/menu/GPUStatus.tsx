import React from "react";
import { CpuIcon, GaugeIcon, ThermometerIcon, ZapIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "../../lib/utils";
import type { GPUInfo } from "../../types/GPUInfo";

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

/** What nvidia-smi can say about each GPU. (torch's per-process numbers are not available in the Go core.) */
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
        const pct = percent(g);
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
              <MemoryRow label="TTS WebUI used VRAM" mb={g.used_vram} total={g.vram} color="bg-sky-500" />
              <MemoryRow label="TTS WebUI cached VRAM" mb={g.cached_vram} total={g.vram} color="bg-violet-500" />
              <MemoryRow label="Used VRAM (system)" mb={g.used_vram_total} total={g.vram} color={level(pct)} />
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
