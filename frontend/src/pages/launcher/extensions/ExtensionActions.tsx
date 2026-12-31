import { Link } from "react-router-dom";
import { Button, buttonClass, kit } from "../../../components/kit";
import { cn } from "../../../lib/utils";
import { PYTHON_PLATFORM, blocker, openHref, requirementText } from "./model";
import type { Ext } from "./types";
import type { ExtensionsStore } from "./useExtensions";

/**
 * The buttons of one entry. Every page shows the same ones; where this port cannot change extensions they are there
 * and disabled, with the reason on hover. Open works everywhere.
 */
export function ExtensionActions({ entry: e, store, showOpen = true, className }: { entry: Ext; store: ExtensionsStore; showOpen?: boolean; className?: string }) {
  const { busy, canManage } = store;
  const locked = !canManage;
  const why = locked ? "Done on the control port" : undefined;
  const open = showOpen ? openHref(e, store.audioCpp) : "";
  const blocked = blocker(e);
  return (
    <div className={cn("flex max-w-full shrink-0 flex-wrap justify-end gap-2", className)}>
      {open && (
        <Link className={buttonClass("secondary")} to={open}>
          Open
        </Link>
      )}
      {e.onnx_model ? (
        <Button variant="danger" disabled={!!busy} onClick={() => store.removeModel(e)}>
          Remove
        </Button>
      ) : (
        <>
          {!e.builtin && !e.installed && (
            <Button variant="primary" disabled={locked || !!busy || !!blocked} title={why ?? (blocked ? requirementText(blocked) : undefined)} onClick={() => store.run(e, "install")}>
              Install
            </Button>
          )}
          {/* Python is removed under Platforms, Disk, which knows whether engines still use it */}
          {!e.builtin && e.installed && e.package_name !== PYTHON_PLATFORM && (
            <>
              {e.kind !== "platform" && (
                <>
                  <Button disabled={locked || !!busy} title={why} onClick={() => store.run(e, "latest-version")}>
                    Check update
                  </Button>
                  <Button disabled={locked || !!busy} title={why} onClick={() => store.run(e, "install")}>
                    Update
                  </Button>
                </>
              )}
              <Button variant="danger" disabled={locked || !!busy} title={why} onClick={() => store.run(e, "uninstall")}>
                Uninstall
              </Button>
            </>
          )}
          {e.can_be_disabled && e.installed && (
            <Button disabled={locked || !!busy} title={why} onClick={() => store.toggle(e)}>
              {e.disabled ? "Enable" : "Disable"}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/** "Vulkan (GPU) (59 MB, needs a GPU driver with Vulkan)"; sizes from 1000 MB in GB. */
const buildLabel = (r: ExtensionsStore["audioRows"][number]) => {
  const size = !r.approx_mb ? "" : r.approx_mb < 1000 ? `${r.approx_mb} MB` : `${(r.approx_mb / 1000).toFixed(1)} GB`;
  const notes = [size, r.detail].filter(Boolean).join(", ");
  return notes ? `${r.label} (${notes})` : r.label;
};

/** Which audio.cpp build an install brings; drawn only on an entry whose install brings one. */
export function AudioCppBuildPicker({ entry: e, store }: { entry: Ext; store: ExtensionsStore }) {
  if (e.installed || !store.canManage || !store.installsAudio(e)) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <label htmlFor={`audio-row-${e.package_name}`}>audio.cpp build to install:</label>
      <select id={`audio-row-${e.package_name}`} className={cn(kit.field, "py-1 text-xs")} value={store.audioRow} onChange={(ev) => store.setAudioRow(ev.target.value)}>
        {store.audioRows.map((r) => (
          <option key={r.name} value={r.name}>
            {buildLabel(r)}
          </option>
        ))}
      </select>
    </div>
  );
}
