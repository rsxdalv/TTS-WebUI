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
};

/** How a model is deleted: which platform's uninstall route, and the id it takes (audio.cpp: `id`, ONNX: `package`). */
export type RemoveSpec = { platform: "audiocpp" | "onnx"; id: string };

/** A model a platform lists: the folder it is in, and what to show about it. `remove` is absent for one that cannot be deleted here, and `note` says why. */
export type KnownModel = {
  dir: string;
  name: string;
  href: string;
  installed: boolean;
  facts: string;
  remove?: RemoveSpec;
  note?: string;
};

export type StoredModel = {
  dir: string;
  name: string;
  href?: string;
  bytes: number;
  facts: string;
  remove?: RemoveSpec;
  note?: string;
};

/** The body of the uninstall request for a model. */
export const removeRequest = (r: RemoveSpec): { path: string; body: Record<string, string> } =>
  r.platform === "audiocpp"
    ? { path: "/api/go-data/audiocpp/uninstall", body: { id: r.id } }
    : { path: "/api/go-data/onnx/uninstall", body: { package: r.id } };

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
  /** The model folders on disk the platform does not list as installed (a leftover, or a model of another version). */
  unlisted: { dir: string; bytes: number }[];
};

/** How the platforms are called and where their listing is; one not named here is shown by its folder name. */
export const PLATFORM_TITLES: Record<string, { title: string; href?: string }> = {
  audiocpp: { title: "audio.cpp", href: "/audiocpp" },
  onnx: { title: "ONNX", href: "/onnx" },
};

/** The platforms as the page shows them: the models by size on disk, named from the platform's list. */
export const platformViews = (platforms: DiskPlatform[], known: Record<string, KnownModel[]>): PlatformView[] =>
  platforms.map((p) => {
    const list = known[p.name] ?? [];
    const models: StoredModel[] = [];
    const unlisted: { dir: string; bytes: number }[] = [];
    for (const m of p.models) {
      const k = list.find((x) => x.dir === m.dir && x.installed);
      if (k) models.push({ dir: m.dir, name: k.name, href: k.href, bytes: m.bytes, facts: k.facts, remove: k.remove, note: k.note });
      else unlisted.push({ dir: m.dir, bytes: m.bytes });
    }
    const named = PLATFORM_TITLES[p.name];
    return {
      id: p.name,
      title: named?.title ?? p.name,
      href: named?.href,
      bytes: p.bytes,
      partial: !!p.partial,
      parts: p.parts,
      models: models.sort((a, b) => b.bytes - a.bytes),
      unlisted,
    };
  });
