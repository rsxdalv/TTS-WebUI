import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAudioCppModels } from "../../../functions/audioCppModels";
import { goGetJson } from "../../../functions/goData";
import type { OnnxEngine } from "../../../functions/onnxEngines";
import { controlUrl, usePrivileges } from "../../../functions/privileges";
import { applyStepMessage, type StepInfo } from "../install-steps";
import { getOnnxUserModels, onnxModelRow, removeOnnxModel } from "../onnxUserModels";
import { fetchExtensionList, runOp, setExtensionEnabled } from "./api";
import type { CacheChoice, Ext, GPUAsk, ListAnswer, Op } from "./types";

export interface PendingGpu {
  ext: Ext;
  ask: GPUAsk;
  pick: string;
  cache: CacheChoice;
}

/**
 * Everything a page needs to list extensions and act on them: the list (the same on both ports) with the ONNX
 * searcher's models in it, whether this port may change them, and the operations with their progress. A page that
 * calls the operations also renders <OperationDialog store={store} />.
 */
type AudioBuilds = { rows: { name: string; label: string; approx_mb?: number; detail?: string }[]; installed?: string };

/** Shown when the platform's status cannot be asked. */
const FALLBACK_ROWS: AudioBuilds["rows"] = [
  { name: "cpu", label: "CPU" },
  { name: "vulkan", label: "Vulkan (GPU)" },
  { name: "cuda", label: "CUDA (NVIDIA GPU)" },
];

export function useExtensions() {
  const [data, setData] = useState<ListAnswer | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState("");
  const [onnxModels, setOnnxModels] = useState<OnnxEngine[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [steps, setSteps] = useState<StepInfo[]>([]);
  const [ask, setAsk] = useState<PendingGpu | null>(null);
  // The audio.cpp build is chosen for an install that installs the audiocpp platform:
  // the platform itself, or a model while it is missing or out of date. Until one is
  // picked it is the installed build, so an update does not change it.
  const [pickedRow, setAudioRow] = useState("");
  const [audioBuilds, setAudioBuilds] = useState<AudioBuilds>({ rows: FALLBACK_ROWS });
  const abort = useRef<AbortController | null>(null);
  const privileges = usePrivileges();
  const audioCpp = useAudioCppModels();

  const reload = useCallback(async () => {
    const models = getOnnxUserModels()
      .then(setOnnxModels)
      .catch(() => undefined); // the rest of the page does not depend on it
    const list = fetchExtensionList()
      .then((r) => {
        setData(r.list);
        setCanManage(r.canManage);
        setError("");
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    const builds = goGetJson<{ rows?: AudioBuilds["rows"]; row?: string }>("/api/go-data/audiocpp/status")
      .then((s) => setAudioBuilds({ rows: s.rows?.length ? s.rows : FALLBACK_ROWS, installed: s.row }))
      .catch(() => undefined); // the server keeps the installed build when none is sent
    await Promise.all([list, models, builds]);
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const entries = useMemo(() => [...(data?.extensions ?? []), ...(onnxModels.map(onnxModelRow) as Ext[])], [data, onnxModels]);

  const installsAudio = (e: Ext) =>
    e.package_name === "audiocpp" || e.requirements_state.some((r) => r.name === "audiocpp" && r.state === "missing");

  const run = async (ext: Ext, op: Op, gpu?: string, cache?: CacheChoice) => {
    if (op === "uninstall" && !window.confirm(`Uninstall ${ext.name}?`)) return;
    setBusy(ext.package_name);
    setAsk(null);
    setSteps([]);
    const row = op === "install" && installsAudio(ext) ? pickedRow || audioBuilds.installed : undefined;
    setLog([
      `> ${op} ${ext.package_name}${gpu ? ` (GPU: ${gpu})` : ""}${gpu && cache ? ` (model cache: ${cache.kind})` : ""}${row ? ` (audio.cpp build: ${row})` : ""}`,
    ]);
    abort.current = new AbortController();
    try {
      const res = await runOp(
        op,
        ext.package_name,
        (l) => setLog((prev) => [...prev, l]),
        gpu,
        abort.current.signal,
        row,
        (m) => setSteps((prev) => applyStepMessage(prev, m)),
        cache,
      );
      if (typeof res === "object") {
        // The uv platform is installed first and needs the GPU choice.
        setLog((prev) => [...prev, "The uv platform must be installed first: choose the GPU."]);
        setAsk({ ext, ask: res, pick: res.proposed, cache: { kind: "default", path: "" } });
        return;
      }
      setLog((prev) => [...prev, res ? "Done." : "Failed."]);
    } catch (e: unknown) {
      const cancelled = e instanceof DOMException && e.name === "AbortError";
      setLog((prev) => [
        ...prev,
        cancelled ? "Cancelled. Install again to continue; downloads are kept." : `Error: ${e instanceof Error ? e.message : String(e)}`,
      ]);
    } finally {
      abort.current = null;
      setBusy(null);
      await reload();
    }
  };

  /** Removes a model installed from the ONNX searcher. Unlike the rest, this works on both ports. */
  const removeModel = async (ext: Ext) => {
    if (!window.confirm(`Remove ${ext.name}?`)) return;
    setBusy(ext.package_name);
    try {
      await removeOnnxModel(ext.package_name);
    } catch (e: unknown) {
      setLog([`Error: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setBusy(null);
      await reload();
    }
  };

  /** Enables a disabled extension, or disables an enabled one. */
  const toggle = async (ext: Ext) => {
    setBusy(ext.package_name);
    try {
      await setExtensionEnabled(ext.package_name, ext.disabled);
      setLog([`${ext.disabled ? "Enabled" : "Disabled"} ${ext.package_name}`]);
    } catch (e: unknown) {
      setLog([`Error: ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      setBusy(null);
      await reload();
    }
  };

  return {
    /** null until the first answer. */
    data,
    /** Why the list could not be read; "" otherwise. */
    error,
    /** The catalog's entries (platforms among them) and the ONNX searcher's models. */
    entries,
    /** For categoryOf and openHref. */
    audioCpp,
    /** Install, update, uninstall, enable and disable work from this page (the control port). */
    canManage,
    /** The same page on the control port, for when canManage is false; "" if there is none. */
    manageUrl: privileges && !canManage ? controlUrl(privileges) : "",
    /** The package an operation is running on. */
    busy,
    reload,
    run,
    removeModel,
    toggle,
    installsAudio,
    audioRow: pickedRow || audioBuilds.installed || "cpu",
    audioRows: audioBuilds.rows,
    setAudioRow,
    log,
    steps,
    ask,
    setAsk,
    cancel: () => abort.current?.abort(),
    closeLog: () => {
      setLog([]);
      setSteps([]);
    },
  };
}

export type ExtensionsStore = ReturnType<typeof useExtensions>;
