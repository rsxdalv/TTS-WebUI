import React from "react";
import { goGetJson } from "./goData";

/** An engine of the onnx platform as the Go core lists it. */
export type OnnxEngine = {
  package: string;
  name: string;
  installed: boolean;
  voices: number;
  language: string;
  license: string;
  platform_ready: boolean;
  detail?: string;
  /** How it runs: the model kind and the sherpa-onnx release it needs. */
  kind?: string;
  engine?: string;
  /** Installed from the Onnx searcher (it can be removed there), not pinned. */
  user?: boolean;
  /** What the sidebar groups by: "kitten", "piper", another voice collection, or the kind. */
  family?: string;
  /** Of a catalog model: its voice with the quality ("amy, low"), and its build ("" = default, "int8"). */
  voice?: string;
  precision?: string;
  /** Of a family that has sizes (Kitten, pinned or installed): "nano 0.8", "mini 0.8". */
  size?: string;
  /** The extension package of the Python model this is another build of, as the platform says. */
  build_of?: string;
  /** What it takes and gives: which page runs it. Absent means speech. */
  shape?: OnnxShape;
  /** A speech model that speaks in the voice of a reference clip (and needs its words). */
  reference?: boolean;
  reference_text?: boolean;
  /** Languages a run may choose, and the named options it may send. */
  languages?: string[];
  options?: string[];
};

export type OnnxShape = "speech" | "transcribe" | "process" | "analyze" | "punctuate";

export const isSpeech = (e: OnnxEngine) => (e.shape ?? "speech") === "speech";

/** The page of a model that is not speech, with that model chosen. */
export const onnxShapeHref = (shape: OnnxShape, pkg: string) => `/onnx-${shape}?model=${encodeURIComponent(pkg)}`;

/** The page of one engine: /onnx/<package>. */
export const onnxEngineHref = (pkg: string) => `/onnx/${encodeURIComponent(pkg)}`;

/** One request per page load; a failure is asked again by the next page. */
let pending: Promise<OnnxEngine[]> | null = null;
const askOnce = (): Promise<OnnxEngine[]> => {
  if (!pending) {
    pending = goGetJson<OnnxEngine[]>("/api/go-data/onnx/engines");
    pending.catch(() => {
      pending = null;
    });
  }
  return pending;
};

/** Asked again by the next page: after a model was installed or removed. */
export const refreshOnnxEngines = () => {
  pending = null;
};

/** The speech engines the menu and the model lists show, or null while unknown (loading, or the Go server did not answer). */
export const useOnnxEngines = (): OnnxEngine[] | null => {
  const [engines, setEngines] = React.useState<OnnxEngine[] | null>(null);
  React.useEffect(() => {
    let live = true;
    askOnce()
      .then((e) => live && setEngines(e.filter(isSpeech)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return engines;
};
