import React from "react";
import { hostApiFor, setModuleStatus, type ModuleStatus } from "../ext-host/registry";
import { ExtFramePage, frameManifestOf, type ManifestFrame } from "./ExtFramePage";

/**
 * Frames of the manifest become pages of the app: /ext/<id>, with the sidebar entry the manifest names. They go
 * through the same registry as the add-on modules, so a path another page holds is refused and the Add-ons part of the Installed page
 * lists them. A frame entry that does not parse is shown there as failed; it hides nobody else.
 */
export function registerFrames(frames: ManifestFrame[]): ModuleStatus[] {
  const out: ModuleStatus[] = [];
  for (const f of frames) {
    const id = `frame:${f.id}`;
    const name = f.name || f.id;
    const parsed = frameManifestOf(f);
    const base: ModuleStatus = { id, name, state: "failed", pages: [] };
    if (!parsed.ok) {
      out.push({ ...base, message: `frame refused: ${parsed.error}` });
      setModuleStatus(out[out.length - 1]);
      continue;
    }
    const path = `/ext/${f.id}`;
    try {
      hostApiFor(id).registerPage({
        path,
        title: name,
        component: () => <ExtFramePage frame={f} />,
        nav: f.nav ? { label: f.nav.label, group: f.nav.group } : undefined,
      });
      const perms = parsed.manifest.permissions;
      out.push({
        id,
        name,
        state: "loaded",
        pages: [path],
        message: `sandboxed frame${perms.length ? `, asks for ${perms.join(", ")}` : ", no permissions"}`,
      });
    } catch (e) {
      out.push({ ...base, message: e instanceof Error ? e.message : String(e) });
    }
    setModuleStatus(out[out.length - 1]);
  }
  return out;
}
