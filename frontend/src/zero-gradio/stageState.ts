import { unsupportedTypes } from "./ConfigRenderer";
import { EngineDef, StageId, firstPreferred, landingStage, savedBase } from "./registry";
import { BackendState, servedElsewhere, useBackend, usePortKind } from "./useBackend";
import { useEngineAnswer } from "./useEngineAnswer";
import { useExtPages } from "../ext-pages/ExtPage";
import { listProblem } from "../ext-pages/load";
import { extraViews, isVisible, useEnabledViews } from "./enabledViews";

/**
 * What an engine's two backends are doing, and so which stages can be shown
 * right now. `why(stage)` is the reason a stage cannot be shown (undefined: it can).
 * `bundled` is the extension page that names this engine's package (null while the list loads), with its check: the Bundled
 * view draws it. `defaultStage` is the view the page opens on: the first of the extension's preferred views that can be shown
 * (undefined while unknown); `unsupported(stage)` is a view the extension does not list as supported; `fallback` why the
 * shim failed when the engine runs on Gradio in its place ("" when it did not).
 */
export function useStageState(def: EngineDef) {
  const gradioBase = savedBase(def.pkg, "gradio");
  const shimBase = savedBase(def.pkg, "shim");
  const port = usePortKind();
  const gradio = useBackend(def.pkg, "gradio", gradioBase, port);
  const shim = useBackend(def.pkg, "shim", shimBase, port);
  const answer = useEngineAnswer(def.pkg);
  const pages = useExtPages();
  const bundled = pages?.pages.find((p) => p.entry.pkg === def.pkg);
  const fallback = answer?.fallback ?? "";
  const views = answer?.ui_views;
  // Can the view be shown at all, whatever is running now? undefined: not known yet.
  const available = (id: StageId): boolean | undefined => {
    switch (id) {
      case "lite":
        return !fallback;
      case "bundled":
        return pages ? !listProblem(pages) && bundled?.status === "ok" : undefined;
      default:
        return true;
    }
  };
  // The first preferred view that can be shown (an older core sends none: its ui_stage is the one preference)
  const defaultStage = !answer ? undefined : views ? firstPreferred(views.preferred, available) : landingStage(answer.ui_stage);
  // The views the extension is not set up for are dimmed in the choice; they stay reachable (a link, the local override).
  const unsupported = (id: StageId): boolean => !!views && !views.supported.includes(id);
  // The choice shows the preferred views and the ones the user turned on; the rest of the supported ones are offered in Settings.
  const [enabled, setEnabled] = useEnabledViews(def.pkg);
  const visible = (id: StageId): boolean => isVisible(views, enabled, id);
  const extras = extraViews(views);
  const preferredRank = (id: StageId): number => (views ? views.preferred.indexOf(id) + 1 : 0);

  const lacks = (b: BackendState) => (b.kind === "up" ? unsupportedTypes(b.config) : []);
  // Why a backend that is not "up" cannot be drawn, when that is not for lack of a process.
  const unseen = (b: BackendState): string | undefined =>
    b.kind === "checking"
      ? "Checking whether the engine is running…"
      : b.kind === "elsewhere"
        ? "The control port does not serve engine pages; open the app on its normal port."
        : undefined;
  // The view on this port is drawn from an address only the normal port serves.
  const notServedHere = (id: StageId): boolean =>
    id === "lite" ? servedElsewhere(port, def.pkg, "shim", shimBase) : servedElsewhere(port, def.pkg, "gradio", gradioBase);
  const why = (id: StageId): string | undefined => {
    switch (id) {
      case "classic":
        return gradio.kind === "up" ? undefined : (unseen(gradio) ?? "The Gradio engine is not running.");
      case "mirror":
        if (gradio.kind !== "up") return unseen(gradio) ?? "The Gradio engine is not running.";
        return lacks(gradio).length ? `The renderer lacks: ${lacks(gradio).join(", ")}.` : undefined;
      case "lite":
        if (shim.kind !== "up")
          return (
            unseen(shim) ??
            (fallback ? `The Gradio-free shim failed to start (${fallback}); the engine runs on Gradio.` : "The Gradio-free shim is not running.")
          );
        return lacks(shim).length ? `The renderer lacks: ${lacks(shim).join(", ")}.` : undefined;
      case "bundled":
        if (!pages) return "Looking for the extension's page…";
        if (listProblem(pages)) return listProblem(pages);
        if (!bundled) return "This extension brings no page of its own. Install one in Add-ons.";
        if (bundled.status !== "ok") return `The extension's page was not drawn: ${bundled.reasons.join("; ")}`;
        // the page calls the host's /api/gradio routes, which are answered by the Gradio engine (and start it when asked)
        return gradio.kind === "up" ? undefined : (unseen(gradio) ?? "The Gradio engine is not running.");
    }
  };
  // Starting a backend only helps when a backend is what the view lacks: a page that is missing or refused, or the control port, is not fixed by it.
  const startable = (id: StageId) => id !== "bundled" || (!!pages && !listProblem(pages) && bundled?.status === "ok");
  return { port, gradio, shim, gradioBase, shimBase, bundled, notServedHere, startable, why, unsupported, preferredRank, views, visible, extras, enabled, setEnabled, defaultStage, fallback };
}

export type StageState = ReturnType<typeof useStageState>;
