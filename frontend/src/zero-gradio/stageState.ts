import { unsupportedTypes } from "./Renderer";
import { EngineDef, StageId, savedBase } from "./registry";
import { BackendState, useBackend } from "./useBackend";

/**
 * What an engine's two backends are doing, and so which stages can be shown
 * right now. `why(stage)` is the reason a stage cannot be shown (undefined: it can).
 */
export function useStageState(def: EngineDef) {
  const gradioBase = savedBase(def.pkg, "gradio");
  const shimBase = savedBase(def.pkg, "shim");
  const gradio = useBackend(gradioBase);
  const shim = useBackend(shimBase);

  const lacks = (b: BackendState) => (b.kind === "up" ? unsupportedTypes(b.config) : []);
  const why = (id: StageId): string | undefined => {
    switch (id) {
      case "classic":
        return gradio.kind === "up" ? undefined : "The Gradio engine is not running.";
      case "mirror":
        if (gradio.kind !== "up") return "The Gradio engine is not running.";
        return lacks(gradio).length ? `The renderer lacks: ${lacks(gradio).join(", ")}.` : undefined;
      case "lite":
        if (shim.kind !== "up") return "The Gradio-free shim is not running.";
        return lacks(shim).length ? `The renderer lacks: ${lacks(shim).join(", ")}.` : undefined;
      case "custom":
        if (!def.generated) return "No generated tab for this engine yet.";
        return shim.kind === "up" || gradio.kind === "up" ? undefined : "Neither backend is running.";
    }
  };
  // The generated tab prefers the shim (a call there is a few ms, Gradio's queue costs about 100) and falls back to Gradio.
  const customBase = shim.kind === "up" ? shimBase : gradioBase;
  return { gradio, shim, gradioBase, shimBase, customBase, why };
}

export type StageState = ReturnType<typeof useStageState>;
