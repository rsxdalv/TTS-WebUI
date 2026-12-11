import React from "react";
import { errorText, goGetJson } from "../../../functions/goData";
import { OnnxEngine, refreshOnnxEngines } from "../../../functions/onnxEngines";
import type { Entry, Install } from "./types";
import { refreshDisk } from "./useDisk";
import { progressAfter } from "./installProgress";

/**
 * What this app has installed, and installing and removing. These go to the app's own Go server
 * (/api/go-data/onnx/install, uninstall), not the catalog's; install is only accepted on the control port.
 */
export const useInstalls = (onError: (message: string) => void) => {
  /** By package id. */
  const [installed, setInstalled] = React.useState<Record<string, OnnxEngine>>({});
  const [install, setInstall] = React.useState<Install | null>(null);
  const installAbort = React.useRef<AbortController | null>(null);
  const loadInstalled = React.useCallback(() => {
    goGetJson<OnnxEngine[]>("/api/go-data/onnx/engines")
      .then((list) => setInstalled(Object.fromEntries(list.filter((x) => x.installed).map((x) => [x.package, x]))))
      .catch(() => setInstalled({})); // the Go server is not there: nothing is shown as installed
  }, []);
  React.useEffect(loadInstalled, [loadInstalled]);

  /** Installs a catalog model on demand: the engine it needs first if that is missing. The Go side streams one JSON object per line. */
  const installModel = async (e: Entry) => {
    const ctl = new AbortController();
    installAbort.current = ctl;
    const lines: string[] = [];
    let progress: number | undefined;
    const show = (state: Install["state"]) =>
      setInstall({ name: e.name, lines: [...lines], state, progress: state === "running" ? progress : undefined });
    show("running");
    let ok = false;
    try {
      const response = await fetch("/api/go-data/onnx/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctl.signal,
        body: JSON.stringify({ name: e.name, url: e.url, sha256: e.sha256, size: e.size }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `${response.status}`);
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let end: number;
        while ((end = buffer.indexOf("\n")) >= 0) {
          const text = buffer.slice(0, end).trim();
          buffer = buffer.slice(end + 1);
          if (!text) continue;
          const message = JSON.parse(text);
          if (message.line) {
            lines.push(message.line);
            progress = progressAfter(message.line, progress);
          }
          if (message.done) ok = message.ok === true;
          show("running");
        }
      }
    } catch (err) {
      lines.push(ctl.signal.aborted ? "Cancelled: nothing was installed." : errorText(err));
    }
    show(ok ? "done" : "failed");
    refreshOnnxEngines();
    refreshDisk();
    loadInstalled();
  };

  const removeModel = async (pkg: string) => {
    try {
      const response = await fetch("/api/go-data/onnx/uninstall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ package: pkg }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `${response.status}`);
      refreshOnnxEngines();
      refreshDisk();
      loadInstalled();
    } catch (err) {
      onError(errorText(err));
    }
  };

  return {
    installed,
    install,
    installModel,
    removeModel,
    cancelInstall: () => installAbort.current?.abort(),
    closeInstall: () => setInstall(null),
  };
};
