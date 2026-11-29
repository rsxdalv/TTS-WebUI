import { unsupportedTypes } from "./Renderer";
import { EngineDef, StageId, landingStage, savedBase } from "./registry";
import { BackendState, useBackend } from "./useBackend";
import { useEngineAnswer } from "./useEngineAnswer";

/**
 * What an engine's two backends are doing, and so which stages can be shown
 * right now. `why(stage)` is the reason a stage cannot be shown (undefined: it can).
 * `defaultStage` is the stage the engine starts on (from its ui_stage; undefined while unknown) and `fallback` why the
 * shim failed when the engine runs on Gradio in its place ("" when it did not).
 */
export function useStageState(def: EngineDef) {
  const gradioBase = savedBase(def.pkg, "gradio");
  const shimBase = savedBase(def.pkg, "shim");
  const gradio = useBackend(gradioBase);
  const shim = useBackend(shimBase);
  const answer = useEngineAnswer(def.pkg);
  const defaultStage = answer ? landingStage(answer.ui_stage, def) : undefined;
  const fallback = answer?.fallback ?? "";

  const lacks = (b: BackendState) => (b.kind === "up" ? unsupportedTypes(b.config) : []);
  const why = (id: StageId): string | undefined => {
    switch (id) {
      case "classic":
        return gradio.kind === "up" ? undefined : "The Gradio engine is not running.";
      case "mirror":
        if (gradio.kind !== "up") return "The Gradio engine is not running.";
        return lacks(gradio).length ? `The renderer lacks: ${lacks(gradio).join(", ")}.` : undefined;
      case "lite":
        if (shim.kind !== "up")
          return fallback
            ? `The Gradio-free shim failed to start (${fallback}); the engine runs on Gradio.`
            : "The Gradio-free shim is not running.";
        return lacks(shim).length ? `The renderer lacks: ${lacks(shim).join(", ")}.` : undefined;
      case "custom":
        if (!def.generated) return "No generated tab for this engine yet.";
        return shim.kind === "up" || gradio.kind === "up" ? undefined : "Neither backend is running.";
    }
  };
  // The generated tab prefers the shim (a call there is a few ms, Gradio's queue costs about 100) and falls back to Gradio.
  const customBase = shim.kind === "up" ? shimBase : gradioBase;
  return { gradio, shim, gradioBase, shimBase, customBase, why, defaultStage, fallback };
}

export type StageState = ReturnType<typeof useStageState>;
