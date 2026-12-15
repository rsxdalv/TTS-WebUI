/**
 * Settings > Storage, "Platforms": what the native platforms (audio.cpp, ONNX, ...) keep under platforms/. The
 * size on disk comes from GET /api/go-data/disk/platforms (a folder per model, nothing known about which model
 * it is); which model a folder is comes from the platform's own list (its `dir`). This file pairs them.
 */

export type DiskPlatform = {
  name: string;
  path: string;
  bytes: number;
  partial?: boolean;
  parts: { name: string; bytes: number }[];
  models: { dir: string; bytes: number }[];
  /** The programs under the platform (its runtime), largest first; paths relative to the platform folder. */
  exes?: { path: string; bytes: number }[];
  /** What the platform wrote about itself (platform.json): version, row, runtime ... */
  meta?: Record<string, string>;
  /** What the platform noted when its runtime was removed (the way back): label, bytes, removed_at. */
  removed?: { label?: string; bytes?: number; removed_at?: string };
};

/** The runtime that was removed and can be restored: what it was, how big, when it went. */
export type RestoreView = { label: string; bytes: number; removedAt: string };

/** How a model is deleted: which platform's uninstall route, and the id it takes (audio.cpp: `id`, ONNX: `package`). */
export type RemoveSpec = { platform: "audiocpp" | "onnx"; id: string };

/** How a model is installed again from here: only a pinned ONNX model has one (the others come from the searcher or the Extensions pages). */
export type InstallSpec = { platform: "onnx"; id: string };

/** A model a platform lists: the folder it is in, and what to show about it. `remove` is absent for one that cannot be deleted here, and `note` says why. */
export type KnownModel = {
  dir: string;
  name: string;
  href: string;
  installed: boolean;
  facts: string;
  remove?: RemoveSpec;
  install?: InstallSpec;
  note?: string;
};

export type StoredModel = {
  dir: string;
  name: string;
  href?: string;
  bytes: number;
  facts: string;
  remove?: RemoveSpec;
  install?: InstallSpec;
  note?: string;
};

/** A listed model that is not on disk (a pinned one after its delete): it can be installed again from the page. */
export type MissingModel = { dir: string; name: string; href?: string; facts: string; install: InstallSpec };

/** The body of the uninstall request for a model. */
export const removeRequest = (r: RemoveSpec): { path: string; body: Record<string, string> } =>
  r.platform === "audiocpp"
    ? { path: "/api/go-data/audiocpp/uninstall", body: { id: r.id } }
    : { path: "/api/go-data/onnx/uninstall", body: { package: r.id } };

/** The route that installs a pinned model again: it streams like the searcher's install (control port only: it writes files). */
export const installRequest = (i: InstallSpec): { path: string; body: Record<string, string> } => ({
  path: "/api/go-data/onnx/install-pinned",
  body: { package: i.id },
});

/** The platform's runtime: the program that does the work, with the files it needs, as installed. */
export type RuntimeView = {
  /** "audio.cpp v0.9.6 · vulkan", "sherpa-onnx v1.13.8". */
  name: string;
  bytes: number;
  /** The programs, the one the platform generates with first, then the largest. */
  programs: { path: string; bytes: number; main: boolean }[];
};

export type PlatformView = {
  id: string;
  title: string;
  /** The platform's listing page, when it has one. */
  href?: string;
  bytes: number;
  partial: boolean;
  /** The platform's own parts (runtime, bin, catalog ...), largest first. */
  parts: { name: string; bytes: number }[];
  /** The installed models on disk, largest first. */
  models: StoredModel[];
  /** The models the platform lists as installable from here but that are not on disk (a deleted pinned model). */
  missing: MissingModel[];
  /** The model folders on disk the platform does not list as installed (a leftover, or a model of another version). */
  unlisted: { dir: string; bytes: number }[];
  /** The runtime, for a platform that has one (audio.cpp, ONNX); its parts are not in `others`. */
  runtime?: RuntimeView;
  /** The parts that are not the runtime (the catalog cache, platform.json), largest first. */
  others: { name: string; bytes: number }[];
  /** A platform that has a runtime, with none installed (it was removed, or never installed). */
  runtimeMissing: boolean;
  /** Set when the runtime was removed from here and the platform kept what it was: it can be restored. */
  restore?: RestoreView;
};

/** How the platforms are called and where their listing is; one not named here is shown by its folder name. */
export const PLATFORM_TITLES: Record<string, { title: string; href?: string }> = {
  audiocpp: { title: "audio.cpp", href: "/audiocpp" },
  onnx: { title: "ONNX", href: "/onnx" },
  // not a platform that generates: the library some models share (core/internal/platform/espeak)
  espeak: { title: "eSpeak NG (shared)" },
};

/**
 * What of a platform's folder is its runtime (the parts of its folder that hold programs), and which program it
 * generates with. A platform not named here has no runtime block: its parts are listed as they are.
 */
export const PLATFORM_RUNTIMES: Record<string, { parts: string[]; main: string }> = {
  audiocpp: { parts: ["bin", "server"], main: "audiocpp_server" },
  onnx: { parts: ["runtime", "runtimes"], main: "sherpa-onnx-offline-tts" },
};

const baseName = (path: string) => (path.split("/").pop() ?? path).replace(/\.exe$/i, "");

const runtimeOf = (p: DiskPlatform, title: string): RuntimeView | undefined => {
  const spec = PLATFORM_RUNTIMES[p.name];
  if (!spec) return undefined;
  const parts = p.parts.filter((x) => spec.parts.includes(x.name));
  if (parts.length === 0) return undefined; // no runtime installed
  const m = p.meta ?? {};
  const name = [m.runtime ?? [title, m.version].filter(Boolean).join(" "), m.runtime ? "" : m.row].filter(Boolean).join(" · ");
  const programs = (p.exes ?? []).map((e) => ({ ...e, main: baseName(e.path) === spec.main }));
  // the program it generates with first; the rest keeps the largest-first order it came in
  programs.sort((a, b) => Number(b.main) - Number(a.main));
  return { name, bytes: parts.reduce((n, x) => n + x.bytes, 0), programs };
};

/** The platforms as the page shows them: the models by size on disk, named from the platform's list. */
export const platformViews = (platforms: DiskPlatform[], known: Record<string, KnownModel[]>): PlatformView[] =>
  platforms.map((p) => {
    const list = known[p.name] ?? [];
    const models: StoredModel[] = [];
    const unlisted: { dir: string; bytes: number }[] = [];
    for (const m of p.models) {
      const k = list.find((x) => x.dir === m.dir && x.installed);
      if (k) models.push({ dir: m.dir, name: k.name, href: k.href, bytes: m.bytes, facts: k.facts, remove: k.remove, install: k.install, note: k.note });
      else unlisted.push({ dir: m.dir, bytes: m.bytes });
    }
    // a listed model with an install route that is not on disk (its folder is absent, not just unlisted)
    const onDisk = new Set(p.models.map((m) => m.dir));
    const missing: MissingModel[] = list.flatMap((k) =>
      k.install && !k.installed && !onDisk.has(k.dir) ? [{ dir: k.dir, name: k.name, href: k.href, facts: k.facts, install: k.install }] : []
    );
    const named = PLATFORM_TITLES[p.name];
    const runtime = runtimeOf(p, named?.title ?? p.name);
    const spec = PLATFORM_RUNTIMES[p.name];
    return {
      id: p.name,
      title: named?.title ?? p.name,
      href: named?.href,
      bytes: p.bytes,
      partial: !!p.partial,
      parts: p.parts,
      models: models.sort((a, b) => b.bytes - a.bytes),
      missing,
      unlisted,
      ...(runtime ? { runtime } : {}),
      others: runtime ? p.parts.filter((x) => !spec.parts.includes(x.name)) : p.parts.filter((x) => !spec?.parts.includes(x.name)),
      runtimeMissing: !!spec && !runtime,
      ...(spec && !runtime && p.removed?.label
        ? { restore: { label: p.removed.label, bytes: p.removed.bytes ?? 0, removedAt: p.removed.removed_at ?? "" } }
        : {}),
    };
  });

/** The uninstall route of a platform's runtime (it keeps the models). */
export const removeRuntimeRequest = (platform: string): { path: string; body: Record<string, never> } | undefined =>
  PLATFORM_RUNTIMES[platform] ? { path: `/api/go-data/${platform}/uninstall-runtime`, body: {} } : undefined;

/**
 * What the confirmation of deleting a runtime says, so the choice is an informed one: what is freed, what stops
 * working and for how long, what stays, and that it cannot be undone.
 */
export const runtimeWarning = (v: PlatformView): string => {
  const r = v.runtime;
  if (!r) return "";
  const size = (n: number) => (n >= 1024 * 1024 * 1024 ? `${(n / 1024 / 1024 / 1024).toFixed(2)} GB` : `${Math.round(n / 1024 / 1024)} MB`);
  const models = v.models.length;
  const lines = [
    `Delete the ${v.title} runtime (${r.name}, ${size(r.bytes)})?`,
    "",
    `• ${size(r.bytes)} are freed.`,
    `• Nothing can generate speech with ${v.title} until the runtime is installed again (Extensions pages), which downloads it again.`,
    models > 0
      ? `• The ${models} installed model${models === 1 ? "" : "s"} (${size(v.models.reduce((n, m) => n + m.bytes, 0))}) stay on disk and work again once the runtime is back.`
      : `• No model is installed, so nothing else is lost.`,
  ];
  if (r.programs.some((p) => p.path.startsWith("runtimes/"))) lines.push("• The other sherpa-onnx versions installed beside it are removed too.");
  if (v.id === "audiocpp") lines.push("• The audio.cpp server is stopped, and a generation that is running is cut off.");
  lines.push("• This cannot be undone.");
  return lines.join("\n");
};

/** The route that installs a removed runtime again (control port only: it downloads a program). */
export const restoreRuntimeRequest = (platform: string): { path: string; body: Record<string, never> } | undefined =>
  PLATFORM_RUNTIMES[platform] ? { path: `/api/go-data/${platform}/restore-runtime`, body: {} } : undefined;

/** The line under the Restore button: what comes back and when it went, so the undo is an informed one too. */
export const restoreNote = (v: PlatformView): string => {
  const r = v.restore;
  if (!r) return "";
  const when = r.removedAt && !Number.isNaN(Date.parse(r.removedAt)) ? ` removed ${new Date(r.removedAt).toISOString().slice(0, 10)},` : "";
  const mb = r.bytes > 0 ? ` about ${Math.round(r.bytes / 1024 / 1024)} MB on disk` : "";
  return `${r.label},${when}${mb}. Restoring downloads it again; the models are not touched.`;
};
